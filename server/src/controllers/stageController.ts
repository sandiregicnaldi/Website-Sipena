
import { Request, Response } from "express";
import { StageService, getDownstreamLabelsDynamic } from "../services/stageService";
import { db } from "../db";
import { stages, projects, users, appSettings, auditLogs, notifications, books, chatConversations, chatParticipants, chatMessages } from "../db/schema";
import { eq, and, asc, desc, or, like, sql } from "drizzle-orm";
import { CATEGORIES } from "../data/categories";
import { z } from "zod";
import { notifyUser, notifyAllAdmins } from "../services/telegramService";
import { writeAuditLog } from "../services/logService";
import { getRequiredSkills } from "../data/skillMapping";
import { autoAssignStages } from "../services/autoAssignService";


const updateStageSchema = z.object({
    label: z.string().optional(),
    description: z.string().nullable().optional(),
    status: z.enum(['draft', 'active', 'review', 'revision', 'done', 'archived']).optional(),
    progress: z.number().min(0).max(100).optional(),
    deadline: z.string().optional(), // Date string
    pjId: z.string().nullable().optional(), // User ID
    coPjId: z.string().nullable().optional(), // User ID (legacy single co-PJ)
    coPjIds: z.array(z.string()).optional(), // Array of User IDs (bebas berapapun kolaborator)
    resultLink: z.string().optional(),
    notes: z.array(z.object({ from: z.string(), text: z.string(), time: z.string() })).optional(),
    score: z.number().min(0).optional(),
    proposalStatus: z.enum(['pending', 'accepted', 'rejected']).nullable().optional(),
    submittedAt: z.string().nullable().optional(),
    checklist: z.array(z.object({
        id: z.string(),
        text: z.string(),
        checked: z.boolean(),
        checkedBy: z.string().optional(),
        checkedByName: z.string().optional(),
        checkedAt: z.string().optional(),
    })).optional(),
    pageCount: z.number().int().min(0).nullable().optional(),
    perPageScore: z.number().min(0).optional(),
    pageMultiplier: z.number().int().min(1).optional(),
    scoreRuleUnlocked: z.boolean().optional(),
    metadata: z.record(z.any()).optional(),
});

function isPerPageStageLabel(label?: string | null) {
    return ['penyuntingan', 'tata letak naskah', 'terjemahkan', 'penyuntingan naskah terjemahan']
        .includes((label || '').trim().toLowerCase());
}

const addNoteSchema = z.object({
    from: z.string(),
    text: z.string(),
    time: z.string(),
    attachment: z.string().optional(),  // URL gambar/file yang dilampirkan (dari clipboard atau file input)
});

export const StageController = {
    async update(req: Request, res: Response) {
        try {
            const data = updateStageSchema.parse(req.body);
            const stageId = String(req.params.id);
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';
            const userId = req.user?.id;

            console.log(`[StageController.update] stageId=${stageId}, isAdmin=${isAdmin}, userId=${userId}, body=`, JSON.stringify(req.body));

            // Fetch stage for authorization checks
            const existingStage = await db.query.stages.findFirst({
                where: eq(stages.id, stageId),
            });

            if (!existingStage) {
                return res.status(404).json({ error: "Stage not found" });
            }

            // Authorization check: only PJ or admin can update
            if (!isAdmin) {
                const isMyStage = (!!userId && existingStage.pjId === userId) || 
                    (!!userId && existingStage.coPjIds && Array.isArray(existingStage.coPjIds) && (existingStage.coPjIds as string[]).includes(userId)) || 
                    (!!userId && existingStage.coPjId === userId);
                const isOnlyAssigning = Object.keys(data).every(k => ['pjId', 'coPjId', 'coPjIds', 'deadline', 'score'].includes(k));

                // --- BYPASS: PJ Penyuntingan sebagai Reviewer Tata Letak Naskah ---
                let isTataLetakReviewer = false;
                const isTataLetakStage = existingStage.label?.trim().toLowerCase() === 'tata letak naskah';
                if (isTataLetakStage) {
                    const stageProject = await db.query.projects.findFirst({
                        where: eq(projects.id, existingStage.projectId),
                        columns: { id: true, category: true, createdBy: true },
                    });
                    if (stageProject?.category === 'terbitan') {
                        const suntingStage = await db.query.stages.findFirst({
                            where: sql`${stages.projectId} = ${existingStage.projectId} AND LOWER(TRIM(${stages.label})) = 'penyuntingan'`
                        });
                        if (suntingStage && suntingStage.pjId === userId) {
                            isTataLetakReviewer = true;
                        }
                    }
                }
                // --- END BYPASS ---

                // For non-lainnya: only the stage's PJ or project creator can update
                // For lainnya: anyone can assign PJ/deadline on unassigned stages
                const stageProjectAuth = await db.query.projects.findFirst({
                    where: eq(projects.id, existingStage.projectId),
                    columns: { id: true, category: true, createdBy: true },
                });
                const isProjectCreator = stageProjectAuth?.createdBy === userId;
                
                // isTataLetakReviewer gets full pass — checked BEFORE the isMyStage gate
                if (!isTataLetakReviewer) {
                    if (data.metadata !== undefined && !isMyStage) {
                        return res.status(403).json({ error: "Forbidden: Hanya Penanggung Jawab (PJ) tahapan ini yang dapat mengisi atau mengubah data/aset tahapan" });
                    }
                    if (!isMyStage && !isProjectCreator) {
                        const isFlexible = !['terbitan', 'medsos', 'keuangan'].includes(stageProjectAuth?.category || '');
                        const isUpdatingLabel = (data.label !== undefined || data.description !== undefined) && Object.keys(data).every(k => ['label', 'description'].includes(k));

                        // Block if: not lainnya, OR lainnya but trying to change more than just pjId/deadline/label
                        if (!isFlexible || (!isOnlyAssigning && !isUpdatingLabel)) {
                            return res.status(403).json({ error: "Forbidden: Anda bukan penanggung jawab tahap ini" });
                        }
                    }

                    // Untuk Terbitan & Medsos: PJ / Kolaborator bisa langsung menyelesaikan tahapan ('done')
                    const isSelfCompleteCategory = ['terbitan', 'medsos'].includes((stageProjectAuth?.category || '').toLowerCase());
                    const allowedStatuses = isSelfCompleteCategory
                        ? ['review', 'active', 'archived', 'done']
                        : ['review', 'active', 'archived'];

                    if (data.status && !allowedStatuses.includes(data.status)) {
                        return res.status(403).json({ error: "Forbidden: Status tidak diizinkan untuk diubah oleh user" });
                    }
                } else {
                    // PJ Penyuntingan sebagai reviewer Tata Letak: boleh set 'done', 'revision', atau 'active'
                    if (data.status && !['done', 'revision', 'active', 'review'].includes(data.status)) {
                        return res.status(403).json({ error: "Forbidden: Status tidak diizinkan untuk reviewer tata letak" });
                    }
                }

                // Non-admin cannot assign PJ or change deadline/collaborators — EXCEPT for 'lainnya' category projects, Project Creator, or PJ of this stage
                if (data.pjId !== undefined || data.deadline || data.coPjId !== undefined || data.coPjIds !== undefined) {
                    const stageProject = await db.query.projects.findFirst({
                        where: eq(projects.id, existingStage.projectId),
                        columns: { id: true, category: true, createdBy: true },
                    });
                    const isFlexible = !['terbitan', 'medsos', 'keuangan'].includes(stageProject?.category || '');
                    const isCreator = stageProject?.createdBy === userId;
                    const isStagePj = !!userId && existingStage.pjId === userId;
                    
                    if (!stageProject || (!isFlexible && !isCreator && !isStagePj)) {
                        return res.status(403).json({ error: "Forbidden: Hanya admin, pembuat proyek, atau PJ tahapan yang bisa mengubah penugasan atau kolaborator" });
                    }
                    if (!isCreator && isStagePj && !isFlexible) {
                        if (data.pjId !== undefined && data.pjId !== existingStage.pjId) {
                            return res.status(403).json({ error: "Forbidden: Anda hanya diizinkan untuk menambah/mengubah kolaborator." });
                        }
                        if (data.deadline && existingStage.deadline && new Date(data.deadline).getTime() !== existingStage.deadline.getTime()) {
                            return res.status(403).json({ error: "Forbidden: Anda tidak diizinkan untuk merubah deadline." });
                        }
                    }
                }
            } else {
                // Admin restriction: cannot update progress, resultLink, or metadata on stages assigned to other PJs
                // EXCEPT when performing QC actions (status change to 'revision' or 'done')
                const isAdminPjOfStage = existingStage.pjId === userId || 
                    (existingStage.coPjIds && Array.isArray(existingStage.coPjIds) && (existingStage.coPjIds as string[]).includes(userId as string)) || 
                    existingStage.coPjId === userId;
                const isQcAction = data.status === 'revision' || data.status === 'done';
                if (!isAdminPjOfStage && existingStage.pjId && !isQcAction) {
                    if (data.progress !== undefined) {
                        return res.status(403).json({ error: "Forbidden: Admin tidak bisa mengubah progress tahapan PJ lain" });
                    }
                    if (data.resultLink) {
                        return res.status(403).json({ error: "Forbidden: Admin tidak bisa mengubah link hasil kerja PJ lain" });
                    }
                    if (data.metadata !== undefined) {
                        return res.status(403).json({ error: "Forbidden: Admin tidak bisa mengubah input atau aset tahapan PJ lain" });
                    }
                }
                if (!isAdminPjOfStage && !existingStage.pjId && data.metadata !== undefined) {
                    return res.status(403).json({ error: "Forbidden: Tahapan belum memiliki PJ. Tentukan PJ terlebih dahulu." });
                }
            }

            // Build updateData explicitly — strip empty strings that would break PostgreSQL types
            const updateData: any = {};
            if (data.label) updateData.label = data.label;
            if (data.description !== undefined) updateData.description = data.description || null;
            if (data.status) updateData.status = data.status;
            if (data.pjId !== undefined) updateData.pjId = data.pjId || null;
            
            // Kolaborator / Co-PJ handling (bebas berapapun jumlahnya)
            if (data.coPjIds !== undefined) {
                const targetPjId = data.pjId !== undefined ? data.pjId : existingStage.pjId;
                const cleanCoPjIds = Array.from(new Set(data.coPjIds.filter(id => id && id !== targetPjId)));
                updateData.coPjIds = cleanCoPjIds;
                updateData.coPjId = cleanCoPjIds[0] || null; // sync legacy column
            } else if (data.coPjId !== undefined) {
                updateData.coPjId = data.coPjId || null;
                updateData.coPjIds = data.coPjId ? [data.coPjId] : [];
            }

            if (data.resultLink) updateData.resultLink = data.resultLink;
            if (data.progress !== undefined) updateData.progress = data.progress;
            if (data.deadline) updateData.deadline = new Date(data.deadline);
            if (data.notes) updateData.notes = data.notes;
            if (data.score !== undefined) updateData.score = data.score;
            if (data.proposalStatus !== undefined) updateData.proposalStatus = data.proposalStatus;
            if (data.pageCount !== undefined) updateData.pageCount = data.pageCount;

            // Perubahan aturan skor per halaman (perPageScore / pageMultiplier)
            if (data.perPageScore !== undefined || data.pageMultiplier !== undefined) {
                if (!isAdmin && !(existingStage as any).scoreRuleUnlocked) {
                    return res.status(403).json({ error: "Aturan skor masih terkunci. Isi alasan buka kunci terlebih dahulu." });
                }
                if (data.perPageScore !== undefined) updateData.perPageScore = data.perPageScore;
                if (data.pageMultiplier !== undefined) updateData.pageMultiplier = data.pageMultiplier;
                // Otomatis mengunci kembali setelah aturan skor disimpan
                updateData.scoreRuleUnlocked = false;
            } else if (data.scoreRuleUnlocked !== undefined && isAdmin) {
                updateData.scoreRuleUnlocked = data.scoreRuleUnlocked;
            }

            // Hitung ulang skor otomatis jika pageCount / perPageScore / pageMultiplier berubah pada tahap per-halaman
            const isPrelimFlag = existingStage.label?.trim().toLowerCase() === 'tata letak naskah' &&
                ((data as any).isPrelimOnly === true || (data as any).meta?.isPrelimOnly === true || (data.score === undefined && Number(existingStage.score) === 5 && data.pageCount === undefined));
            if ((data.pageCount !== undefined || data.perPageScore !== undefined || data.pageMultiplier !== undefined) && isPerPageStageLabel(existingStage.label) && !isPrelimFlag) {
                const effPageCount = data.pageCount !== undefined ? Number(data.pageCount || 0) : Number((existingStage as any).pageCount || 0);
                let effPerPage = updateData.perPageScore !== undefined ? Number(updateData.perPageScore) : ((existingStage as any).perPageScore !== null && (existingStage as any).perPageScore !== undefined ? Number((existingStage as any).perPageScore) : null);
                let effMult = updateData.pageMultiplier !== undefined ? Number(updateData.pageMultiplier) : ((existingStage as any).pageMultiplier ? Number((existingStage as any).pageMultiplier) : null);

                if (effPerPage === null || effMult === null) {
                    const stgProj = await db.query.projects.findFirst({
                        where: eq(projects.id, existingStage.projectId),
                        columns: { category: true, type: true },
                    });
                    let categoriesMap: Record<string, any> = CATEGORIES;
                    const settingsRow = await db.query.appSettings.findFirst({
                        where: sql`${appSettings.key} = 'categories'`,
                    });
                    if (settingsRow?.value) categoriesMap = settingsRow.value as Record<string, any>;
                    const catKey = stgProj?.category?.toLowerCase() || 'terbitan';
                    const typeKey = stgProj?.type || '';
                    const masterStages: any[] = [
                        ...(categoriesMap?.[catKey]?.typeStages?.[typeKey] || []),
                        ...(categoriesMap?.[catKey]?.stages || [])
                    ];
                    const ms = masterStages.find((m: any) => m.label?.trim().toLowerCase() === existingStage.label?.trim().toLowerCase());
                    if (effPerPage === null) effPerPage = Number(ms?.perPageScore || 0);
                    if (effMult === null) effMult = Number(ms?.pageMultiplier || 10) || 10;
                }

                if (effPageCount > 0 && effPerPage > 0) {
                    updateData.score = Math.round((effPageCount / (effMult || 10)) * effPerPage * 100) / 100;
                } else if (data.pageCount === 0 || data.pageCount === null) {
                    updateData.score = 0;
                }
            }
            if (data.checklist !== undefined) {
                const prevChecklist = Array.isArray((existingStage as any).checklist) ? (existingStage as any).checklist : [];
                const prevMap = new Map(prevChecklist.map((c: any) => [c.id, c]));
                updateData.checklist = data.checklist.map((item) => {
                    const prevItem: any = prevMap.get(item.id);
                    if (item.checked) {
                        return {
                            ...item,
                            checkedBy: item.checkedBy || prevItem?.checkedBy || userId || undefined,
                            checkedByName: item.checkedByName || prevItem?.checkedByName || req.user?.name || 'PJ',
                            checkedAt: item.checkedAt || prevItem?.checkedAt || new Date().toISOString(),
                        };
                    }
                    return { id: item.id, text: item.text, checked: false };
                });
            }
            if (data.metadata !== undefined) {
                updateData.metadata = {
                    ...((existingStage.metadata as any) || {}),
                    ...data.metadata
                };
            }

            // Validasi penyelesaian tahapan untuk Terbitan & Medsos
            if (data.status === 'done' && existingStage.status !== 'done') {
                const stageProject = await db.query.projects.findFirst({
                    where: eq(projects.id, existingStage.projectId),
                    columns: { id: true, category: true, title: true },
                });
                const isSelfCompleteCat = ['terbitan', 'medsos'].includes((stageProject?.category || '').toLowerCase());
                if (isSelfCompleteCat) {
                    const finalLink = (data.resultLink ?? existingStage.resultLink ?? '').trim();
                    if (!finalLink) {
                        return res.status(400).json({ error: "Wajib mengisi Link Hasil Kerja sebelum menyelesaikan tahapan!" });
                    }
                    const effectiveChecklist = updateData.checklist !== undefined
                        ? updateData.checklist
                        : (Array.isArray((existingStage as any).checklist) ? (existingStage as any).checklist : []);
                    if (effectiveChecklist.length > 0 && effectiveChecklist.some((c: any) => !c.checked)) {
                        return res.status(400).json({ error: "Harap centang dan konfirmasi semua poin checklist krusial sebelum menyelesaikan tahapan!" });
                    }
                    if (isPerPageStageLabel(existingStage.label) && (stageProject?.category || '').toLowerCase() === 'terbitan') {
                        const effScore = updateData.score !== undefined ? Number(updateData.score) : Number(existingStage.score || 0);
                        const isPrelimDone = existingStage.label?.trim().toLowerCase() === 'tata letak naskah' && effScore === 5;
                        const effPages = updateData.pageCount !== undefined ? Number(updateData.pageCount || 0) : Number((existingStage as any).pageCount || 0);
                        if (!isPrelimDone && effPages <= 0) {
                            return res.status(400).json({ error: "Wajib mengisi Jumlah Halaman yang dikerjakan sebelum menyelesaikan tahapan!" });
                        }
                    }
                    const normStageLabel = existingStage.label?.trim().toLowerCase() || '';
                    if (normStageLabel === 'kendali kualitas' || normStageLabel === 'tinjauan konten') {
                        const allSiblingStages = await db.query.stages.findMany({
                            where: eq(stages.projectId, existingStage.projectId),
                        });
                        const pendingRev = allSiblingStages.find(s => s.order < existingStage.order && s.status === 'revision');
                        if (pendingRev) {
                            return res.status(400).json({
                                error: `Tahap "${pendingRev.label}" masih dalam status revisi dan belum diselesaikan.`
                            });
                        }
                    }
                    if (updateData.progress === undefined) {
                        updateData.progress = 100;
                    }
                }
            }

            // --- PRELIM SAJA: Jika Tata Letak Naskah & isPrelimOnly ---
            if (existingStage.label?.trim().toLowerCase() === 'tata letak naskah' && ((data as any).isPrelimOnly === true || (data as any).meta?.isPrelimOnly === true)) {
                updateData.score = 5;
            }

            // --- BUKU TANPA ISBN: Jika Penerbitan ISBN & isbnCetak === '-' dan isbnDigital === '-' maka poin otomatis 0 ---
            const stageLabelLower = existingStage.label?.trim().toLowerCase() || '';
            if (stageLabelLower.includes('isbn') && !stageLabelLower.includes('dummy') && data.metadata !== undefined) {
                const mergedMeta = {
                    ...((existingStage.metadata as Record<string, any>) || {}),
                    ...((data.metadata as Record<string, any>) || {}),
                };
                const cetakVal = String(mergedMeta.isbnCetak ?? '').trim();
                const digitalVal = String(mergedMeta.isbnDigital ?? '').trim();
                if (cetakVal === '-' && digitalVal === '-') {
                    updateData.score = 0;
                } else if (
                    ((cetakVal && cetakVal !== '-') || (digitalVal && digitalVal !== '-')) &&
                    existingStage.score === 0 &&
                    data.score === undefined
                ) {
                    updateData.score = 3;
                }
            }

            // Saat status berubah menjadi 'review' (PJ mengajukan review)
            if (data.status === 'review') {
                updateData.submittedAt = data.submittedAt ? new Date(data.submittedAt) : new Date();

                // Tambahkan entri log riwayat otomatis ke dalam notes
                if (existingStage.status !== 'review') {
                    let submitterName = 'PJ';
                    if (userId) {
                        const pjUser = await db.query.users.findFirst({
                            where: eq(users.id, userId),
                            columns: { name: true },
                        });
                        if (pjUser?.name) submitterName = pjUser.name;
                    }
                    const nowIso = new Date().toISOString();
                    const existingNotes = Array.isArray(updateData.notes || existingStage.notes)
                        ? (updateData.notes || existingStage.notes)
                        : [];
                    updateData.notes = [
                        ...existingNotes,
                        {
                            from: 'system',
                            text: `[SUBMITTED] Pengajuan review dikirimkan oleh ${submitterName}.`,
                            time: nowIso,
                        }
                    ];
                }
            } else if (data.submittedAt !== undefined) {
                updateData.submittedAt = data.submittedAt ? new Date(data.submittedAt) : null;
            }

            console.log(`[StageController.update] updateData=`, JSON.stringify(updateData));

            // Set approvedAt timestamp (HANYA jika belum pernah disetujui sebelumnya) dan reviewerId saat status disetujui 'done'
            if (data.status === 'done' && existingStage.status !== 'done') {
                if (!existingStage.approvedAt) {
                    updateData.approvedAt = new Date();
                }
                // Jika submittedAt belum pernah ada, cari dari riwayat notifikasi pengajuan review terlebih dahulu!
                if (!existingStage.submittedAt && !updateData.submittedAt) {
                    try {
                        const notif = await db.query.notifications.findFirst({
                            where: and(
                                eq(notifications.projectId, existingStage.projectId),
                                or(
                                    eq(notifications.type, 'review'),
                                    like(notifications.message, '%menunggu review%')
                                ),
                                like(notifications.message, `%${existingStage.label}%`)
                            ),
                            orderBy: [desc(notifications.createdAt)],
                        });
                        if (notif?.createdAt) {
                            updateData.submittedAt = notif.createdAt;
                        } else {
                            updateData.submittedAt = updateData.approvedAt || new Date();
                        }
                    } catch (err) {
                        updateData.submittedAt = updateData.approvedAt || new Date();
                    }
                }
                // Simpan siapa yang approve (khusus PJ Penyuntingan untuk Tata Letak, atau reviewer kategori non-Terbitan/Medsos)
                const stageProjectForRev = await db.query.projects.findFirst({
                    where: eq(projects.id, existingStage.projectId),
                    columns: { id: true, category: true },
                });
                const isSelfCompleteProj = ['terbitan', 'medsos'].includes((stageProjectForRev?.category || '').toLowerCase());

                let isTataLetakReviewerObj = false;
                if (existingStage.label?.trim().toLowerCase() === 'tata letak naskah' && stageProjectForRev?.category === 'terbitan') {
                    const suntingStage = await db.query.stages.findFirst({
                        where: sql`${stages.projectId} = ${existingStage.projectId} AND LOWER(TRIM(${stages.label})) = 'penyuntingan'`
                    });
                    if (suntingStage && suntingStage.pjId === userId && userId !== existingStage.pjId) {
                        isTataLetakReviewerObj = true;
                    }
                }

                if (isTataLetakReviewerObj) {
                    updateData.reviewerId = userId;
                } else if (!isSelfCompleteProj && isAdmin && userId !== existingStage.pjId) {
                    updateData.reviewerId = userId;
                }
            }

            // Fitur B: Auto-fill skor dari master data saat approval
            // Berlaku jika status di-set ke 'done' dan admin TIDAK menginput skor manual (atau skor masih 0)
            if (data.status === 'done' && existingStage.status !== 'done' && updateData.score === undefined) {
                try {
                    const approvalProject = await db.query.projects.findFirst({
                        where: eq(projects.id, existingStage.projectId),
                        columns: { id: true, category: true, type: true, pageCount: true },
                    });
                    if (approvalProject) {
                        let categoriesMap: Record<string, any> = CATEGORIES;
                        const settingsRow = await db.query.appSettings.findFirst({
                            where: sql`${appSettings.key} = 'categories'`,
                        });
                        if (settingsRow?.value) {
                            categoriesMap = settingsRow.value as Record<string, any>;
                        }
                        const catKey = approvalProject.category?.toLowerCase() || 'lainnya';
                        const typeKey = approvalProject.type || '';
                        const masterStages: any[] = [
                            ...(categoriesMap?.[catKey]?.typeStages?.[typeKey] || []),
                            ...(categoriesMap?.[catKey]?.stages || [])
                        ];
                        const ms = masterStages.find((m: any) =>
                            m.label?.trim().toLowerCase() === existingStage.label?.trim().toLowerCase()
                        );
                        if (ms) {
                            let autoScore = 0;
                            const stgPc = (existingStage as any).pageCount;
                            const pc = (stgPc !== null && stgPc !== undefined && Number(stgPc) > 0)
                                ? Number(stgPc)
                                : (Number(approvalProject.pageCount) || 0);
                            const effPerPage = ((existingStage as any).perPageScore !== null && (existingStage as any).perPageScore !== undefined)
                                ? Number((existingStage as any).perPageScore)
                                : Number(ms.perPageScore || 0);
                            const effMultiplier = (existingStage as any).pageMultiplier
                                ? Number((existingStage as any).pageMultiplier)
                                : (Number(ms.pageMultiplier) || 10);
                            if (effPerPage > 0 && pc > 0) {
                                autoScore = Math.round((pc / effMultiplier) * effPerPage * 100) / 100;
                            } else if (ms.score !== undefined) {
                                autoScore = Number(ms.score) || 0;
                            }
                            if (autoScore > 0) {
                                updateData.score = autoScore;
                                console.log(`[auto-fill score] ${existingStage.label}: autoScore=${autoScore} (pageCount=${pc})`);
                            }
                        }
                    }
                } catch (e) {
                    console.error('[auto-fill score] Gagal mengisi skor otomatis:', e);
                }
            }

            const stage = await StageService.updateStage(stageId, updateData);
            res.json(stage);

            // Jika tahapan yang sebelumnya berstatus 'revision' kini selesai ('done'), beritahu Kendali Kualitas / Tinjauan Konten jika sudah aktif
            if (data.status === 'done' && existingStage.status === 'revision') {
                try {
                    const siblingStages = await db.query.stages.findMany({
                        where: eq(stages.projectId, existingStage.projectId),
                    });
                    const gatekeeper = siblingStages.find((s: any) => {
                        const lbl = s.label?.trim().toLowerCase() || '';
                        return (lbl === 'kendali kualitas' || lbl === 'tinjauan konten') && s.status === 'active';
                    });
                    if (gatekeeper && gatekeeper.pjId) {
                        await db.insert(notifications).values({
                            userId: gatekeeper.pjId,
                            type: 'info',
                            title: 'Revisi Telah Diselesaikan',
                            message: `Revisi pada tahap "${existingStage.label}" telah diselesaikan. Silakan periksa kembali di tahap "${gatekeeper.label}".`,
                            projectId: existingStage.projectId,
                        });
                    }
                } catch (notifErr) {
                    console.error('[StageController.update] gatekeeper notify error:', notifErr);
                }
            }

            // Jika tahapan Desain Sampul diupdate coverUrl-nya, sinkronkan ke katalog buku (jika sudah terdaftar)
            if (existingStage.label === 'Desain Sampul' && data.metadata?.coverUrl && existingStage.projectId) {
                try {
                    await db.update(books)
                        .set({ coverUrl: data.metadata.coverUrl, updatedAt: new Date() })
                        .where(eq(books.projectId, existingStage.projectId));
                } catch (bookSyncErr) {
                    console.warn("[StageController.update] Syncing book coverUrl error:", bookSyncErr);
                }
            }

            // Audit log: stage approved
            if (data.status === 'done' && existingStage.status !== 'done') {
                const stageWithProject = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true, pj: true },
                });
                const pjUser = (stageWithProject as any)?.pj;
                let calculatedScore = (stageWithProject as any)?.score !== undefined && (stageWithProject as any)?.score !== null
                    ? Number((stageWithProject as any).score)
                    : 0;
                if (((stageWithProject as any)?.score === undefined || (stageWithProject as any)?.score === null) && (stageWithProject as any)?.project) {
                    try {
                        let categoriesMap: Record<string, any> = CATEGORIES;
                        const settingsRow = await db.query.appSettings.findFirst({
                            where: sql`${appSettings.key} = 'categories'`,
                        });
                        if (settingsRow?.value) {
                            categoriesMap = settingsRow.value as Record<string, any>;
                        }
                        const proj = (stageWithProject as any).project;
                        const catKey = proj.category?.toLowerCase() || 'lainnya';
                        const masterStages: any[] = categoriesMap?.[catKey]?.stages || [];
                        const masterStage = masterStages.find(
                            (s: any) => s.label?.trim().toLowerCase() === existingStage.label?.trim().toLowerCase()
                        );
                        if (masterStage && masterStage.score !== undefined) {
                            if (masterStage.perPageScore && masterStage.perPageScore > 0 && proj.pageCount && proj.pageCount > 0) {
                                const multiplier = Number(masterStage.pageMultiplier) || 1;
                                calculatedScore = Math.round(((proj.pageCount / multiplier) * Number(masterStage.perPageScore)) * 100) / 100;
                            } else {
                                calculatedScore = Number(masterStage.score) || 0;
                            }
                        }
                    } catch (e) {
                        console.error('Failed to compute dynamic score for audit log:', e);
                    }
                }

                writeAuditLog({
                    userId,
                    action: 'approve_stage',
                    target: `${(stageWithProject as any)?.project?.title} → ${existingStage.label}`,
                    targetId: stageId,
                    meta: {
                        projectId: existingStage.projectId,
                        stageLabel: existingStage.label,
                        pjId: existingStage.pjId || null,
                        pjName: pjUser?.name || '—',
                        score: calculatedScore,
                    },
                    ipAddress: req.ip,
                });
            }

            // Audit log: stage review submitted
            if (data.status === 'review' && existingStage.status !== 'review') {
                const stageWithProject = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true, pj: true },
                });
                const pjUser = (stageWithProject as any)?.pj;
                writeAuditLog({
                    userId,
                    action: 'submit_review',
                    target: `${(stageWithProject as any)?.project?.title || 'Proyek'} → ${existingStage.label}`,
                    targetId: stageId,
                    meta: {
                        projectId: existingStage.projectId,
                        stageLabel: existingStage.label,
                        pjId: existingStage.pjId || null,
                        pjName: pjUser?.name || '—',
                        submittedAt: updateData.submittedAt || new Date(),
                        resultLink: updateData.resultLink || existingStage.resultLink || null,
                    },
                    ipAddress: req.ip,
                });
            }

            // Audit log: stage score updated / corrected
            if (data.score !== undefined && existingStage.score !== data.score) {
                const stageWithProject = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true, pj: true },
                });
                const pjUser = (stageWithProject as any)?.pj;
                writeAuditLog({
                    userId,
                    action: 'update_project',
                    target: `Koreksi Poin: ${(stageWithProject as any)?.project?.title} → ${existingStage.label} (${existingStage.score || 0} → ${data.score} Poin)`,
                    targetId: stageId,
                    meta: {
                        projectId: existingStage.projectId,
                        stageLabel: existingStage.label,
                        pjId: existingStage.pjId || null,
                        pjName: pjUser?.name || '—',
                        oldScore: existingStage.score || 0,
                        newScore: data.score,
                    },
                    ipAddress: req.ip,
                });

                // Update approve_stage audit log entries so approval log stays 100% in sync
                try {
                    const approveLogs = await db.query.auditLogs.findMany({
                        where: and(eq(auditLogs.action, 'approve_stage'), eq(auditLogs.targetId, stageId))
                    });
                    for (const al of approveLogs) {
                        await db.update(auditLogs).set({
                            meta: { ...(al.meta as object || {}), score: data.score }
                        }).where(eq(auditLogs.id, al.id));
                    }
                } catch (e) {
                    console.error('Failed to sync approve_stage audit log score:', e);
                }
            }

            // Kirim notifikasi Telegram berdasarkan perubahan status
            if (data.status) {
                // Ambil data proyek & stage lengkap untuk konteks pesan
                const fullStage = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true },
                });

                setImmediate(async () => {
                    if (!fullStage) return;
                    const projectTitle = (fullStage as any).project?.title || stageId;

                    // PJ mengubah status → review: Notif ke semua admin
                    if (data.status === 'review' && existingStage.pjId) {
                        const pjUser = await db.query.users.findFirst({
                            where: eq(users.id, existingStage.pjId),
                            columns: { name: true },
                        });
                        await notifyAllAdmins([
                            `🔍 <b>MENUNGGU REVIEW / QC</b>`,
                            ``,
                            `<b>${pjUser?.name || 'PJ'}</b> telah menyelesaikan tahap:`,
                            `📄 Proyek: <b>${projectTitle}</b>`,
                            `📌 Tahap: <b>${fullStage.label}</b>`,
                            ``,
                            `Silakan lakukan review dan approve/reject di Dasbor Penerbitan.`,
                        ].join('\n'));
                    }

                    // Admin revisi → revision: Notif ke PJ tahap tersebut
                    if (data.status === 'revision' && existingStage.pjId) {
                        const revisionNote = (data.notes as any)?.[data.notes!.length - 1]?.text || '';
                        await notifyUser(existingStage.pjId, [
                            `❌ <b>HASIL KERJA PERLU DIREVISI</b>`,
                            ``,
                            `Tahapan Anda dikembalikan untuk diperbaiki:`,
                            `📄 Proyek: <b>${projectTitle}</b>`,
                            `📌 Tahap: <b>${fullStage.label}</b>`,
                            revisionNote ? `💬 Catatan: <i>${revisionNote}</i>` : '',
                            ``,
                            `Silakan perbaiki dan submit ulang.`,
                        ].filter(Boolean).join('\n'));
                    }

                    // Admin approve → done: Notif ke PJ tahap berikutnya (jika ada)
                    if (data.status === 'done') {
                        const nextStage = await db.query.stages.findFirst({
                            where: and(
                                eq(stages.projectId, fullStage.projectId),
                                eq(stages.status, 'active')
                            ),
                            orderBy: [asc(stages.order)],
                        });
                        if (nextStage?.pjId) {
                            await notifyUser(nextStage.pjId, [
                                `🟢 <b>GILIRAN ANDA DIMULAI</b>`,
                                ``,
                                `Tahap sebelumnya telah disetujui. Kini giliran Anda:`,
                                `📄 Proyek: <b>${projectTitle}</b>`,
                                `📌 Tahap: <b>${nextStage.label}</b>`,
                                ``,
                                `Silakan mulai bekerja dan update progress di Dasbor Penerbitan.`,
                            ].join('\n'));
                        }
                    }
                });
            }

            // Kirim notifikasi saat proposalStatus berubah (accepted/rejected)
            if (data.proposalStatus && existingStage.pjId) {
                const fullStage = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true },
                });
                const projectTitle = (fullStage as any)?.project?.title || stageId;

                setImmediate(async () => {
                    if (!existingStage.pjId) return;
                    if (data.proposalStatus === 'accepted') {
                        // Notif ke PJ Tata Letak bahwa usulan diterima
                        await notifyUser(existingStage.pjId, [
                            `✅ <b>USULAN ANDA DITERIMA</b>`,
                            ``,
                            `Usulan tata letak Anda telah disetujui oleh PJ Penyuntingan.`,
                            `📄 Proyek: <b>${projectTitle}</b>`,
                            `📌 Tahap: <b>${existingStage.label}</b>`,
                            ``,
                            `Silakan ajukan Review di Dasbor Penerbitan.`,
                        ].join('\n'));
                    } else if (data.proposalStatus === 'rejected') {
                        // Notif ke PJ Tata Letak bahwa usulan perlu direvisi
                        await notifyUser(existingStage.pjId, [
                            `🔄 <b>USULAN PERLU DIREVISI</b>`,
                            ``,
                            `Usulan tata letak Anda dikembalikan untuk diperbaiki.`,
                            `📄 Proyek: <b>${projectTitle}</b>`,
                            `📌 Tahap: <b>${existingStage.label}</b>`,
                            ``,
                            `Cek catatan revisi di Dasbor Penerbitan.`,
                        ].join('\n'));
                    }
                });
            }
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors });
            }
            console.error("[StageController.update] error:", error);
            res.status(500).json({ error: (error as any)?.message || "Failed to update stage" });
        }
    },

    async claim(req: Request, res: Response) {
        try {
            const id = String(req.params.id);
            const { deadline } = req.body;
            const sessionUser = req.user;

            if (!sessionUser) return res.status(401).json({ error: "Unauthorized" });
            if (!deadline) return res.status(400).json({ error: "Deadline harus diisi" });

            // Fetch full user from DB — req.user hanya berisi data session (skills tidak ikut)
            const fullUserRows = await db.select().from(users).where(eq(users.id, sessionUser.id)).limit(1);
            const user = fullUserRows[0];
            if (!user) return res.status(401).json({ error: "User tidak ditemukan" });

            const stageRows = await db.select().from(stages).where(eq(stages.id, id)).limit(1);
            const stage = stageRows[0];
            if (!stage) return res.status(404).json({ error: "Tahapan tidak ditemukan" });

            if (stage.pjId) return res.status(400).json({ error: "Tahapan ini sudah diambil oleh orang lain" });

            const requiredSkills = getRequiredSkills(stage.label);
            const userSkills = ((user as any).skills || []).map((s: string) => s.toLowerCase());
            
            console.log(`[claim] stageLabel=${stage.label}, requiredSkills=${JSON.stringify(requiredSkills)}, userSkills=${JSON.stringify(userSkills)}, userRole=${user.role}`);
            
            let isSkillMatched = false;
            if (requiredSkills.length === 0) {
                isSkillMatched = true; // No specific skill required — anyone can take it
            } else {
                isSkillMatched = requiredSkills.some(skill => userSkills.includes(skill.toLowerCase()));
            }

            if (!isSkillMatched && user.role !== 'admin' && !(user as any).isReviewer) {
                console.log(`[claim] REJECTED — userSkills=${JSON.stringify(userSkills)}, required=${JSON.stringify(requiredSkills)}`);
                return res.status(403).json({ error: `Keahlian Anda tidak sesuai. Tahapan ini membutuhkan: ${requiredSkills.join(', ')}. Keahlian Anda: ${userSkills.join(', ') || '(kosong)'}` });
            }

            const deadlineDate = new Date(deadline);
            if (isNaN(deadlineDate.getTime())) {
                return res.status(400).json({ error: "Format deadline tidak valid" });
            }

            // Format deadline Date
            const [updated] = await db.update(stages)
                .set({
                    pjId: user.id,
                    deadline: deadlineDate,
                    status: 'active'
                })
                .where(eq(stages.id, id))
                .returning();

            writeAuditLog({
                userId: user.id,
                action: 'claim_stage',
                target: `Stage: ${stage.label}`,
                targetId: id,
                meta: { deadline },
                ipAddress: req.ip,
            });

            res.json({ message: "Berhasil mengambil tahapan", data: updated });
        } catch (error: any) {
            console.error('[StageController.claim] error:', error);
            res.status(500).json({ error: error.message || "Gagal mengambil tahapan" });
        }
    },

    async delete(req: Request, res: Response) {
        try {
            const stageId = String(req.params.id);
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';
            const userId = req.user?.id;

            // Fetch stage for authorization checks
            const existingStage = await db.query.stages.findFirst({
                where: eq(stages.id, stageId),
                with: { project: true }
            });

            if (!existingStage) {
                return res.status(404).json({ error: "Stage not found" });
            }

            const isMyStage = existingStage.pjId === userId;
            const isProjectCreator = existingStage.project?.createdBy === userId;

            // Authorization: Only Admin, Project Creator, or PJ of the stage can delete
            if (!isAdmin && !isProjectCreator && !isMyStage) {
                return res.status(403).json({ error: "Forbidden: Anda tidak memiliki akses untuk menghapus tahap ini" });
            }

            await StageService.deleteStage(stageId);

            // Audit log
            if (req.user) {
                writeAuditLog({
                    userId: req.user.id,
                    action: 'delete_project', // fallback if delete_stage doesn't exist
                    target: 'STAGES',
                    targetId: stageId,
                    meta: { note: `User ${req.user.name} menghapus stage ${stageId}` }
                });
            }

            res.json({ message: "Stage deleted successfully" });
        } catch (error: any) {
            console.error('[StageController.delete] error:', error);
            res.status(500).json({ error: error.message || "Gagal menghapus stage" });
        }
    },

    async addNote(req: Request, res: Response) {
        try {
            const note = addNoteSchema.parse(req.body);
            const stage = await StageService.addNote(String(req.params.id), note);
            res.json(stage);
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors });
            }
            res.status(500).json({ error: "Failed to add note" });
        }
    },

    async getCandidates(req: Request, res: Response) {
        try {
            const result = await StageService.getCandidates(String(req.params.id));
            res.json(result);
        } catch (error: any) {
            if (error.message === "Stage not found") {
                return res.status(404).json({ error: "Stage not found" });
            }
            console.error(error);
            res.status(500).json({ error: "Failed to get candidates" });
        }
    },

    async getCandidatesByLabel(req: Request, res: Response) {
        try {
            const label = req.query.label;
            if (!label) {
                return res.status(400).json({ error: "Label is required" });
            }
            const result = await StageService.getCandidatesByLabel(String(label));
            res.json(result);
        } catch (error: any) {
            console.error(error);
            res.status(500).json({ error: "Failed to get candidates" });
        }
    },

    async create(req: Request, res: Response) {
        try {
            const schema = z.object({
                projectId: z.string(),
                label: z.string().min(1),
                description: z.string().optional(),
                order: z.number(),
            });
            const data = schema.parse(req.body);
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';
            if (!isAdmin) {
                const project = await db.query.projects.findFirst({
                    where: eq(projects.id, data.projectId),
                    columns: { id: true, category: true },
                });
                const isFlexible = !['terbitan', 'medsos', 'keuangan'].includes(project?.category || '');
                if (!project || !isFlexible) {
                    return res.status(403).json({ error: "Forbidden: Hanya admin yang bisa menambahkan tahapan ke proyek terstruktur" });
                }
            }
            const [newStage] = await db
                .insert(stages)
                .values({
                    projectId: data.projectId,
                    label: data.label,
                    description: data.description || null,
                    order: data.order,
                    status: 'active', // Lainnya stages start as active so PJ can immediately work on them
                })
                .returning();
            res.status(201).json(newStage);
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors });
            }
            res.status(500).json({ error: "Failed to create stage" });
        }
    },

    async requestRevision(req: Request, res: Response) {
        try {
            const { reason } = z.object({ reason: z.string().min(5, "Alasan minimal 5 karakter") }).parse(req.body);
            const stageId = String(req.params.id);
            const userId = req.user?.id;
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';

            const existingStage = await db.query.stages.findFirst({
                where: eq(stages.id, stageId),
            });

            if (!existingStage) return res.status(404).json({ error: "Stage not found" });
            if (existingStage.status !== 'done') {
                return res.status(400).json({ error: "Hanya bisa mengajukan revisi untuk tahapan yang sudah selesai (done)" });
            }

            // Only PJ of the stage OR Admin can request revision
            if (!isAdmin && existingStage.pjId !== userId) {
                return res.status(403).json({ error: "Forbidden: Hanya PJ atau Admin yang bisa mengajukan revisi" });
            }

            const requesterUser = await db.query.users.findFirst({
                where: eq(users.id, userId!),
                columns: { name: true },
            });

            const currentNotes = (existingStage.notes as any[]) || [];
            const newNote = {
                from: requesterUser?.name || (isAdmin ? 'Admin' : 'PJ'),
                text: `[REVISI] ${reason}`,
                time: new Date().toISOString()
            };
            const newNotes = [...currentNotes, newNote];

            const [updated] = await db.update(stages)
                .set({
                    status: 'active',
                    revisionReason: reason,
                    revisionCount: (existingStage.revisionCount || 0) + 1,
                    notes: newNotes,
                    revisedAt: new Date(),
                })
                .where(eq(stages.id, stageId))
                .returning();

            res.json(updated);

            // Audit log: revision requested — include revisionCount so frontend shows "Ke-X" correctly
            const stageWithProject = await db.query.stages.findFirst({
                where: eq(stages.id, stageId),
                with: { project: true, pj: true },
            });
            const newRevisionCount = (existingStage.revisionCount || 0) + 1;
            writeAuditLog({
                userId,
                action: 'revise_stage',
                target: `${(stageWithProject as any)?.project?.title} → ${existingStage.label}`,
                targetId: stageId,
                meta: {
                    reason,
                    revisionCount: newRevisionCount,
                    projectId: existingStage.projectId,
                    stageLabel: existingStage.label,
                    pjName: (stageWithProject as any)?.pj?.name || '—',
                },
                ipAddress: req.ip,
            });

            // Kirim notifikasi Telegram
            setImmediate(async () => {
                const fullStage = await db.query.stages.findFirst({
                    where: eq(stages.id, stageId),
                    with: { project: true },
                });
                if (!fullStage) return;
                const projectTitle = (fullStage as any).project?.title || stageId;

                if (isAdmin && existingStage.pjId) {
                    // Admin buka revisi → beri tahu PJ
                    await notifyUser(existingStage.pjId, [
                        `🔄 <b>REVISI DIBUKA KEMBALI</b>`,
                        ``,
                        `Admin telah membuka kembali tahapan Anda untuk direvisi:`,
                        `📄 Proyek: <b>${projectTitle}</b>`,
                        `📌 Tahap: <b>${fullStage.label}</b>`,
                        `💬 Alasan: <i>${reason}</i>`,
                        ``,
                        `Silakan lakukan perbaikan dan submit ulang.`,
                    ].join('\n'));
                } else {
                    // PJ ajukan revisi → beri tahu semua admin
                    await notifyAllAdmins([
                        `🔄 <b>PERMINTAAN REVISI OLEH PJ</b>`,
                        ``,
                        `<b>${requesterUser?.name || 'PJ'}</b> mengajukan revisi tahapan:`,
                        `📄 Proyek: <b>${projectTitle}</b>`,
                        `📌 Tahap: <b>${fullStage.label}</b>`,
                        `💬 Alasan: <i>${reason}</i>`,
                        ``,
                        `Tahapan kini kembali aktif dan dapat diedit PJ.`,
                    ].join('\n'));
                }
            });
        } catch (error) {
            if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors[0]?.message || error.errors });
            console.error("[StageController.requestRevision] error:", error);
            res.status(500).json({ error: "Failed to request revision" });
        }
    },

    async updateResultLink(req: Request, res: Response) {
        try {
            const { url } = z.object({ url: z.string().url("URL tidak valid, harus diawali http:// atau https://") }).parse(req.body);
            const stageId = String(req.params.id);
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';

            if (!isAdmin) return res.status(403).json({ error: "Forbidden: Hanya admin yang bisa mengubah link hasil kerja" });

            const existingStage = await db.query.stages.findFirst({ where: eq(stages.id, stageId) });
            if (!existingStage) return res.status(404).json({ error: "Stage not found" });

            const [updated] = await db.update(stages)
                .set({ resultLink: url })
                .where(eq(stages.id, stageId))
                .returning();

            res.json(updated);
        } catch (error) {
            if (error instanceof z.ZodError) return res.status(400).json({ error: error.errors[0]?.message || error.errors });
            console.error("[StageController.updateResultLink] error:", error);
            res.status(500).json({ error: "Failed to update result link" });
        }
    },

    /**
     * POST /api/stages/auto-assign-preview
     * Preview penugasan otomatis PJ dan deadline sebelum proyek benar-benar dibuat.
     * Body: { category: string, stages: [{ label, order }], startDate?: string }
     */
    async autoAssignPreview(req: Request, res: Response) {
        try {
            const { category, stages: stageList, startDate, workflow } = req.body;

            if (!category || !Array.isArray(stageList) || stageList.length === 0) {
                return res.status(400).json({ error: "category dan stages wajib diisi" });
            }

            // Normalisasi input stages: pastikan label & order ada
            const normalized = stageList
                .filter((s: any) => s.label)
                .map((s: any, idx: number) => ({
                    label: String(s.label).trim(),
                    order: Number(s.order) || idx + 1,
                }));

            const start = startDate ? new Date(startDate) : new Date();
            const wf: 'sequential' | 'parallel' = workflow === 'parallel' ? 'parallel' : 'sequential';
            const result = await autoAssignStages(normalized, start, wf, category);

            // Format response agar deadline jadi string ISO
            const formatted = result.map((r) => ({
                ...r,
                deadline: r.deadline ? r.deadline.toISOString() : null,
            }));

            return res.json({ assignments: formatted });
        } catch (error) {
            console.error("[StageController.autoAssignPreview] error:", error);
            res.status(500).json({ error: "Gagal menghitung prakiraan penugasan" });
        }
    },

    /**
     * PATCH /api/projects/:id/stages/reorder
     * Mengatur ulang urutan tahapan kerja pada proyek berkategori fleksibel.
     * Body: { stageIds: string[] }
     */
    async reorder(req: Request, res: Response) {
        try {
            const projectId = String(req.params.id);
            const { stageIds } = z.object({
                stageIds: z.array(z.string()).min(1, "Daftar tahapan tidak boleh kosong"),
            }).parse(req.body);

            const userId = req.user?.id;
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';

            // Ambil data proyek beserta tahapannya
            const project = await db.query.projects.findFirst({
                where: eq(projects.id, projectId),
                with: {
                    stages: true,
                },
            });

            if (!project) {
                return res.status(404).json({ error: "Proyek tidak ditemukan" });
            }

            if (project.status === 'archived') {
                return res.status(400).json({ error: "Urutan tahapan tidak dapat diubah pada proyek yang telah diarsipkan" });
            }

            // Validasi kategori fleksibel
            const isFlexible = !['terbitan', 'medsos', 'keuangan'].includes(project.category?.toLowerCase() || '');
            if (!isFlexible) {
                return res.status(400).json({ error: "Pengubahan urutan tahapan hanya didukung untuk kategori fleksibel (Lainnya, Promosi, Bimtek, Deposit)" });
            }

            // Validasi hak akses: Admin, Reviewer, Project Creator, atau Personil/PJ yang terdaftar pada tahapan proyek
            const isCreator = project.createdBy === userId;
            const isProjectPJ = (project.stages || []).some(s => {
                const sCoPjIds = (s.coPjIds && Array.isArray(s.coPjIds)) ? s.coPjIds : (s.coPjId ? [s.coPjId] : []);
                return s.pjId === userId || sCoPjIds.includes(userId as string);
            });

            if (!isAdmin && !isCreator && !isProjectPJ) {
                return res.status(403).json({ error: "Forbidden: Anda tidak memiliki akses untuk mengatur urutan tahapan proyek ini" });
            }

            // Validasi bahwa seluruh stageId memang milik proyek ini
            const existingStageMap = new Map((project.stages || []).map(s => [s.id, s]));
            for (const id of stageIds) {
                if (!existingStageMap.has(id)) {
                    return res.status(400).json({ error: `Tahapan dengan ID ${id} tidak terdaftar pada proyek ini` });
                }
            }

            // Jalankan update urutan secara atomik dalam transaksi
            await db.transaction(async (tx) => {
                for (let i = 0; i < stageIds.length; i++) {
                    await tx.update(stages)
                        .set({ order: i + 1 })
                        .where(and(
                            eq(stages.id, stageIds[i]),
                            eq(stages.projectId, projectId)
                        ));
                }
            });

            // Ambil daftar stages terbaru yang sudah terurut
            const updatedStages = await db.query.stages.findMany({
                where: eq(stages.projectId, projectId),
                orderBy: (stages, { asc }) => [asc(stages.order)],
                with: { pj: true, coPj: true, reviewer: true },
            });

            return res.json({ success: true, stages: updatedStages });
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors[0]?.message || error.errors });
            }
            console.error("[StageController.reorder] error:", error);
            res.status(500).json({ error: "Gagal mengatur ulang urutan tahapan" });
        }
    },

    /**
     * POST /api/stages/:id/send-revision
     * Khusus PJ Kendali Kualitas (Terbitan) atau PJ Tinjauan Konten (Media Sosial)
     * untuk mengembalikan hasil kerja ke tahapan sebelumnya agar direvisi.
     */
    async sendRevisionFromQc(req: Request, res: Response) {
        try {
            const qcStageId = String(req.params.id);
            const schema = z.object({
                targetStageId: z.string().uuid(),
                reason: z.string().trim().min(3, "Catatan revisi minimal 3 karakter"),
            });
            const { targetStageId, reason } = schema.parse(req.body);
            const userId = req.user?.id;
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';

            const qcStage = await db.query.stages.findFirst({
                where: eq(stages.id, qcStageId),
                with: { project: true },
            });
            if (!qcStage) {
                return res.status(404).json({ error: "Tahapan QC / Tinjauan Konten tidak ditemukan" });
            }

            const catKey = (qcStage.project?.category || '').toLowerCase();
            const normQcLabel = (qcStage.label || '').trim().toLowerCase();
            const isValidGatekeeper =
                (catKey === 'terbitan' && (normQcLabel === 'kendali kualitas' || normQcLabel === 'proofread')) ||
                (catKey === 'medsos' && normQcLabel === 'tinjauan konten');

            if (!isValidGatekeeper) {
                return res.status(400).json({ error: "Fitur ini hanya berlaku untuk tahap Kendali Kualitas, Proofread (Terbitan), atau Tinjauan Konten (Media Sosial)" });
            }

            const isQcPj = !!userId && (
                qcStage.pjId === userId ||
                qcStage.coPjId === userId ||
                (Array.isArray(qcStage.coPjIds) && (qcStage.coPjIds as string[]).includes(userId))
            );
            if (!isAdmin && !isQcPj) {
                return res.status(403).json({ error: "Forbidden: Anda bukan penanggung jawab tahap ini" });
            }

            const targetStage = await db.query.stages.findFirst({
                where: eq(stages.id, targetStageId),
                with: { pj: true },
            });
            if (!targetStage || targetStage.projectId !== qcStage.projectId) {
                return res.status(404).json({ error: "Tahapan tujuan revisi tidak ditemukan pada proyek ini" });
            }
            if (targetStage.order >= qcStage.order) {
                return res.status(400).json({ error: "Hanya dapat mengembalikan revisi ke tahapan sebelum tahap ini" });
            }

            const normTargetLabel = (targetStage.label || '').trim().toLowerCase();
            if (catKey === 'terbitan' && normQcLabel === 'kendali kualitas') {
                const allowedQcTargets = ['tata letak naskah', 'desain sampul', 'pembuatan dummy'];
                if (!allowedQcTargets.includes(normTargetLabel)) {
                    return res.status(400).json({
                        error: "Kendali Kualitas hanya dapat mengembalikan revisi ke Tata Letak Naskah, Desain Sampul, atau Pembuatan Dummy"
                    });
                }
            }
            if (catKey === 'terbitan' && normQcLabel === 'proofread') {
                if (normTargetLabel !== 'penyuntingan') {
                    return res.status(400).json({
                        error: "Proofread hanya dapat mengembalikan revisi ke tahapan Penyuntingan"
                    });
                }
            }

            const now = new Date();
            const nowIso = now.toISOString();
            const senderName = req.user?.name || qcStage.label;
            const existingNotes = Array.isArray(targetStage.notes) ? targetStage.notes : [];
            const newRevisionCount = (targetStage.revisionCount || 0) + 1;

            const updatedTarget = await StageService.updateStage(targetStageId, {
                status: 'revision',
                proposalStatus: null,
                revisionReason: reason,
                revisionCount: newRevisionCount,
                revisedAt: now,
                notes: [
                    ...existingNotes,
                    {
                        from: senderName,
                        text: `[REVISI dari ${qcStage.label}] ${reason}`,
                        time: nowIso,
                    }
                ],
            });

            // Opsi A (Estafet rapi):
            // 1. Turunkan status Kendali Kualitas / Proofread / Tinjauan Konten ke 'draft' sementara menunggu revisi (agar beban kerja PJ berkurang).
            // 2. Reset tahapan turunan yang bergantung pada targetStage ke 'draft' (dan proposalStatus: null) agar aktif estafet kembali setelah revisi selesai.
            const allProjectStages = await db.query.stages.findMany({
                where: eq(stages.projectId, qcStage.projectId),
            });
            let downstreamLabels = new Set<string>();
            if (catKey === 'terbitan') {
                const settingsRow = await db.query.appSettings.findFirst({
                    where: sql`${appSettings.key} = 'categories'`,
                });
                const catsMap: any = settingsRow?.value || {};
                const masterStages: any[] = [
                    ...(catsMap?.terbitan?.typeStages?.[qcStage.project?.type || ''] || []),
                    ...(catsMap?.terbitan?.stages || [])
                ];
                downstreamLabels = getDownstreamLabelsDynamic(targetStage.label || '', masterStages);
            }

            await db.update(stages)
                .set({ status: 'draft' })
                .where(eq(stages.id, qcStageId));

            for (const st of allProjectStages) {
                if (st.id === targetStageId || st.id === qcStageId) continue;
                const lbl = (st.label || '').trim().toLowerCase();
                if (downstreamLabels.has(lbl) && st.status !== 'draft') {
                    await db.update(stages)
                        .set({ status: 'draft', proposalStatus: null })
                        .where(eq(stages.id, st.id));
                }
            }

            // Kirim notifikasi Telegram ke PJ & Co-PJ tahap tujuan
            const recipientIds = new Set<string>();
            if (targetStage.pjId) recipientIds.add(targetStage.pjId);
            if (targetStage.coPjId) recipientIds.add(targetStage.coPjId);
            if (Array.isArray(targetStage.coPjIds)) {
                (targetStage.coPjIds as string[]).forEach(id => id && recipientIds.add(id));
            }
            for (const rid of recipientIds) {
                notifyUser(
                    rid,
                    `🔄 <b>Revisi Tahapan (Ke-${newRevisionCount})</b>\n` +
                    `📂 Proyek: <b>${qcStage.project?.title || 'Proyek'}</b>\n` +
                    `📌 Tahap: <b>${targetStage.label}</b>\n` +
                    `🔍 Dikembalikan oleh: ${senderName} (${qcStage.label})\n` +
                    `💬 Catatan: <i>${reason}</i>\n\n` +
                    `Silakan lakukan perbaikan dan selesaikan tahapan kembali.`
                ).catch(() => {});
            }

            // Audit log
            writeAuditLog({
                userId,
                action: 'revise_stage',
                target: `${qcStage.project?.title || ''} — ${targetStage.label} (dari ${qcStage.label})`,
                targetId: targetStageId,
                ipAddress: req.ip,
                meta: {
                    projectId: qcStage.projectId,
                    fromStage: qcStage.label,
                    revisionReason: reason,
                    revisionCount: newRevisionCount,
                },
            });

            return res.json({ success: true, targetStage: updatedTarget });
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors[0]?.message || error.errors });
            }
            console.error("[StageController.sendRevisionFromQc] error:", error);
            res.status(500).json({ error: "Gagal mengirim revisi ke tahapan sebelumnya" });
        }
    },

    /**
     * POST /api/stages/:id/unlock-score-rule
     * Membuka kunci aturan skor per halaman pada tahap Penyuntingan / Tata Letak Naskah / Terjemahan.
     * Alasan wajib diisi, masuk ke catatan proyek DAN chat personal Admin & Reviewer (non-fatal).
     */
    async unlockScoreRule(req: Request, res: Response) {
        try {
            const stageId = String(req.params.id);
            const schema = z.object({
                reason: z.string().trim().min(3, "Alasan perubahan aturan skor wajib diisi (minimal 3 karakter)"),
            });
            const { reason } = schema.parse(req.body);
            const userId = req.user?.id;
            const isAdmin = req.user?.role === 'admin' || req.user?.isReviewer === true || req.user?.role === 'reviewer';

            if (!userId) {
                return res.status(401).json({ error: "Unauthorized" });
            }

            const existingStage = await db.query.stages.findFirst({
                where: eq(stages.id, stageId),
                with: { project: true },
            });
            if (!existingStage) {
                return res.status(404).json({ error: "Tahapan tidak ditemukan" });
            }

            const isMyStage = existingStage.pjId === userId ||
                existingStage.coPjId === userId ||
                (Array.isArray(existingStage.coPjIds) && (existingStage.coPjIds as string[]).includes(userId));
            if (!isAdmin && !isMyStage) {
                return res.status(403).json({ error: "Forbidden: Anda bukan penanggung jawab tahapan ini" });
            }

            const senderName = req.user?.name || 'PJ';
            const now = new Date();
            const nowIso = now.toISOString();
            const existingNotes = Array.isArray(existingStage.notes) ? existingStage.notes : [];

            const updatedStage = await StageService.updateStage(stageId, {
                scoreRuleUnlocked: true,
                scoreRuleUnlockReason: reason,
                notes: [
                    ...existingNotes,
                    {
                        from: senderName,
                        text: `[BUKA KUNCI ATURAN SKOR] ${reason}`,
                        time: nowIso,
                    }
                ],
            } as any);

            // Kirim pesan ke chat personal seluruh Admin & Reviewer (non-fatal agar tidak menggagalkan proses)
            try {
                const reviewersAndAdmins = await db.query.users.findMany({
                    where: sql`(${users.role} IN ('admin', 'reviewer') OR ${users.isReviewer} = true) AND ${users.status} = 'active'`,
                    columns: { id: true, name: true },
                });

                const chatContent =
                    `🔓 Permintaan Ubah Aturan Skor\n` +
                    `Proyek: ${existingStage.project?.title || '-'}\n` +
                    `Tahap: ${existingStage.label}\n` +
                    `PJ: ${senderName}\n` +
                    `Alasan: ${reason}`;

                for (const target of reviewersAndAdmins) {
                    if (!target.id || target.id === userId) continue;
                    try {
                        const existingConv = await db.execute(sql`
                            SELECT c.id
                            FROM chat_conversations c
                            JOIN chat_participants p1 ON c.id = p1.conversation_id AND p1.user_id = ${userId}
                            JOIN chat_participants p2 ON c.id = p2.conversation_id AND p2.user_id = ${target.id}
                            WHERE c.type = 'direct'
                            LIMIT 1;
                        `);

                        let convId: any = existingConv.rows?.[0]?.id;
                        if (!convId) {
                            const [newConv] = await db.insert(chatConversations).values({
                                type: 'direct',
                                createdBy: userId,
                                lastMessageAt: now,
                            }).returning();
                            convId = newConv.id;
                            await db.insert(chatParticipants).values([
                                { conversationId: convId, userId, role: 'member' },
                                { conversationId: convId, userId: target.id, role: 'member' },
                            ]);
                        }

                        await db.insert(chatMessages).values({
                            conversationId: convId,
                            senderId: userId,
                            content: chatContent,
                            createdAt: now,
                            updatedAt: now,
                        });
                        await db.update(chatConversations)
                            .set({ lastMessageAt: now, updatedAt: now })
                            .where(eq(chatConversations.id, convId));
                    } catch (singleChatErr) {
                        console.error(`[unlockScoreRule] Gagal kirim chat ke ${target.id}:`, singleChatErr);
                    }
                }
            } catch (chatErr) {
                console.error("[unlockScoreRule] Gagal mengirim chat personal ke admin/reviewer:", chatErr);
            }

            writeAuditLog({
                userId,
                action: 'update_project',
                target: `Buka Kunci Aturan Skor: ${existingStage.project?.title || ''} → ${existingStage.label}`,
                targetId: stageId,
                meta: { projectId: existingStage.projectId, stageLabel: existingStage.label, reason },
                ipAddress: req.ip,
            });

            return res.json({ success: true, stage: updatedStage });
        } catch (error) {
            if (error instanceof z.ZodError) {
                return res.status(400).json({ error: error.errors[0]?.message || error.errors });
            }
            console.error("[StageController.unlockScoreRule] error:", error);
            res.status(500).json({ error: "Gagal membuka kunci aturan skor" });
        }
    },
};
