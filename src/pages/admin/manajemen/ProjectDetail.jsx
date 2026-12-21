import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom'
import { useApp } from '../../../context/AppContext'
import { CATEGORIES, STATUS_LABELS } from '../../../data/categories'
import { api } from '../../../services/api'
import { useDialog } from '../../../context/DialogContext'
import Toast from '../../../components/Toast'
import ImageCropModal from '../../../components/ImageCropModal'
import InlineNipGenerator from '../../../components/InlineNipGenerator'

export default function ProjectDetail() {
    const { id } = useParams()
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const { projects, updateProject, deleteProject, updateStage, addStageNote, createStage, reorderStages, addNotification, isAdmin, isReviewer, currentUser, categoriesMap, refreshData } = useApp()
    const { showAlert, showConfirm } = useDialog()
    const discussionRef = useRef(null)
    const isDraggingRef = useRef(false)
    const activeStageItemRef = useRef(null)
    const coverFileRef = useRef(null)
    const dummyPdfFileRef = useRef(null)
    const [draggedStageIdx, setDraggedStageIdx] = useState(null)
    const [dragOverStageIdx, setDragOverStageIdx] = useState(null)
    const [isReordering, setIsReordering] = useState(false)
    const [cropModal, setCropModal] = useState({
        isOpen: false,
        imageSrc: null,
        title: 'Sesuaikan & Potong Sampul Depan',
        aspectRatio: 3 / 4,
        fileName: 'cover.webp',
    })

    const getStageDynamicScore = (proj, stg, catsMap = categoriesMap) => {
        if (!proj || !stg) return 0
        const catKey = proj.category?.toLowerCase() || 'lainnya'

        // 1. Jika stg.score sudah terdefinisi di database (termasuk 0 atau 5),
        // gunakan stg.score tersebut terlepas dari statusnya (done/active/revision/review)
        // agar skor yang sudah dikoreksi Admin tidak pernah reset kembali ke master data!
        if (stg.score !== undefined && stg.score !== null) {
            return Number(stg.score)
        }

        if (['lainnya', 'promosi', 'bimtek'].includes(catKey)) {
            return Number(stg.score) || 0
        } else {
            const masterStages = catsMap?.[catKey]?.stages || []
            const masterStage = masterStages.find(s => s.label?.trim().toLowerCase() === stg.label?.trim().toLowerCase())
            
            if (masterStage && masterStage.score !== undefined) {
                if (masterStage.perPageScore && masterStage.perPageScore > 0 && proj.pageCount && proj.pageCount > 0) {
                    const multiplier = Number(masterStage.pageMultiplier) || 1
                    return Math.round(((proj.pageCount / multiplier) * Number(masterStage.perPageScore)) * 100) / 100
                }
                
                return Number(masterStage.score) || 0
            }

            return Number(stg.score) || 0
        }
    }

    const project = projects.find(p => p.id === id)
    const [selectedStageIdx, setSelectedStageIdx] = useState(null)
    const [stageFilter, setStageFilter] = useState('all') // 'all' | 'my' | 'active'
    const [isCompletedCollapsed, setIsCompletedCollapsed] = useState(true)
    const [noteText, setNoteText] = useState('')
    const [noteAttachment, setNoteAttachment] = useState(null)
    const [isUploadingNote, setIsUploadingNote] = useState(false)
    const [resultLink, setResultLink] = useState(null)
    const [localProgress, setLocalProgress] = useState(null)
    const [showReviewConfirm, setShowReviewConfirm] = useState(false)
    const [showUsulanModal, setShowUsulanModal] = useState(false)
    const [usulanAction, setUsulanAction] = useState('')
    const [usulanConfirmed, setUsulanConfirmed] = useState(false)
    const [editingStageId, setEditingStageId] = useState(null)
    const [editingStageLabel, setEditingStageLabel] = useState('')
    const [usulanNote, setUsulanNote] = useState('')
    const [usulanScore, setUsulanScore] = useState(0)

    // Stage Custom Output Metadata States (Tahap 5 NIP & Tahun, Tahap 9 ISBN)
    const [nipInput, setNipInput] = useState('')
    const [publishYearInput, setPublishYearInput] = useState(new Date().getFullYear())
    const [isbnCetakInput, setIsbnCetakInput] = useState('')
    const [isbnDigitalInput, setIsbnDigitalInput] = useState('')
    const [isUploadingAsset, setIsUploadingAsset] = useState(false)

    const stages = project?.stages || []
    const getCurrentStageIdx = (proj) => {
        if (!proj?.stages || proj.stages.length === 0) return 0
        const idx = proj.stages.findIndex(s =>
            s.status !== 'done' && s.status !== 'archived'
        )
        return idx >= 0 ? idx : proj.stages.length - 1
    }
    const activeStageIdx = selectedStageIdx !== null ? selectedStageIdx : getCurrentStageIdx(project)
    const activeStage = stages[activeStageIdx]

    // Reset local input states when active stage changes to prevent state leakage/autofill carryover
    useEffect(() => {
        setResultLink(null)
        setLocalProgress(null)
        setIsEditingDescription(false)
        setEditingDescriptionValue('')
        setStagePageCountInput(activeStage?.pageCount !== null && activeStage?.pageCount !== undefined ? String(activeStage.pageCount) : '')
        setRuleScoreInput(null)
        setRuleMultiplierInput(null)

        if (activeStage?.metadata) {
            setNipInput(activeStage.metadata.nip || '')
            setPublishYearInput(activeStage.metadata.publishYear || new Date().getFullYear())
            setIsbnCetakInput(activeStage.metadata.isbnCetak || '')
            setIsbnDigitalInput(activeStage.metadata.isbnDigital || '')
        } else {
            setNipInput('')
            setPublishYearInput(new Date().getFullYear())
            setIsbnCetakInput('')
            setIsbnDigitalInput('')
        }
        
        // Tandai catatan tahapan ini sebagai telah dibaca
        if (activeStage?.id) {
            try {
                const LS_KEY = 'note_last_seen'
                const lastSeen = JSON.parse(localStorage.getItem(LS_KEY) || '{}')
                lastSeen[activeStage.id] = new Date().toISOString()
                localStorage.setItem(LS_KEY, JSON.stringify(lastSeen))
            } catch (e) {}
        }
    }, [activeStageIdx, activeStage?.id, activeStage?.notes?.length, activeStage?.metadata])

    // Auto-scroll timeline stage list so the active stage is visible
    useEffect(() => {
        if (activeStageItemRef.current) {
            activeStageItemRef.current.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
            })
        }
    }, [activeStageIdx])

    // Auto-select stage dari query param ?stageId=xxx (navigasi dari FloatingNoteAlert)
    useEffect(() => {
        const targetStageId = searchParams.get('stageId')
        if (!targetStageId || !stages.length) return
        const idx = stages.findIndex(s => s.id === targetStageId)
        if (idx >= 0) {
            setSelectedStageIdx(idx)
            // Hapus query param dari URL agar tidak tertinggal saat user navigasi manual
            setSearchParams({}, { replace: true })
            // Scroll ke section catatan & diskusi setelah render
            setTimeout(() => {
                discussionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }, 400)
        }
    }, [searchParams, stages])

    // QC modal states
    const [showQcModal, setShowQcModal] = useState(false)
    const [qcAction, setQcAction] = useState('') // 'approve' or 'revise'
    const [qcConfirmed, setQcConfirmed] = useState(false)
    const [qcScore, setQcScore] = useState(0)
    const [revisionNote, setRevisionNote] = useState('')
    const [isApprovingQc, setIsApprovingQc] = useState(false)

    // Checklist & self-completion states (Terbitan & Medsos)
    const [checklistConfirmItem, setChecklistConfirmItem] = useState(null)
    const [isSavingChecklist, setIsSavingChecklist] = useState(false)
    const [isCompletingStage, setIsCompletingStage] = useState(false)

    // Gatekeeper revision modal (Kendali Kualitas & Tinjauan Konten)
    const [showGatekeeperRevModal, setShowGatekeeperRevModal] = useState(false)
    const [gatekeeperTargetStageId, setGatekeeperTargetStageId] = useState('')
    const [gatekeeperRevReason, setGatekeeperRevReason] = useState('')
    const [isSendingGatekeeperRev, setIsSendingGatekeeperRev] = useState(false)

    // Per-stage pageCount & locked score rule states (Penyuntingan, Tata Letak, Terjemahan)
    const [stagePageCountInput, setStagePageCountInput] = useState('')
    const [isSavingPageCount, setIsSavingPageCount] = useState(false)
    const [ruleScoreInput, setRuleScoreInput] = useState(null)
    const [ruleMultiplierInput, setRuleMultiplierInput] = useState(null)
    const [isSavingScoreRule, setIsSavingScoreRule] = useState(false)
    const [showUnlockRuleModal, setShowUnlockRuleModal] = useState(false)
    const [unlockRuleReason, setUnlockRuleReason] = useState('')
    const [isUnlockingRule, setIsUnlockingRule] = useState(false)

    // Next stage assignment
    const [nextStageIdx, setNextStageIdx] = useState('')
    const [nextPjId, setNextPjId] = useState('')
    const [nextDeadline, setNextDeadline] = useState('')
    // Add stage for lainnya
    const [newStageName, setNewStageName] = useState('')
    const [newStageDescription, setNewStageDescription] = useState('')
    const [showAddStage, setShowAddStage] = useState(false)
    const [isEditingDescription, setIsEditingDescription] = useState(false)
    const [editingDescriptionValue, setEditingDescriptionValue] = useState('')

    // Duplikat proyek
    const [showDuplicateModal, setShowDuplicateModal] = useState(false)
    const [duplicateTitle, setDuplicateTitle] = useState('')
    const [isDuplicating, setIsDuplicating] = useState(false)

    // Assign pending stage modal
    const [showAssignModal, setShowAssignModal] = useState(false)
    const [assignStageIdx, setAssignStageIdx] = useState(null)
    const [assignPjId, setAssignPjId] = useState('')
    const [assignCoPjId, setAssignCoPjId] = useState('')
    const [assignCoPjIds, setAssignCoPjIds] = useState([])
    const [assignDeadline, setAssignDeadline] = useState('')
    const [assignScore, setAssignScore] = useState(0)

    // Per-stage inline deadline input (Terbitan)
    const [stageDeadlineInput, setStageDeadlineInput] = useState({})
    const [stageDeadlineErrors, setStageDeadlineErrors] = useState({})

    // API-driven PJ candidates
    const [candidates, setCandidates] = useState([])
    const [candidatesLoading, setCandidatesLoading] = useState(false)
    const [selectedWorkload, setSelectedWorkload] = useState(null)
    // For QC next stage candidates
    const [nextCandidates, setNextCandidates] = useState([])
    const [nextCandidatesLoading, setNextCandidatesLoading] = useState(false)
    const [nextSelectedWorkload, setNextSelectedWorkload] = useState(null)

    // Auto-update selected workload warning when candidates list or assigned PJ changes
    useEffect(() => {
        if (assignPjId && candidates.length > 0) {
            const candidate = candidates.find(c => c.id === assignPjId)
            setSelectedWorkload(candidate?.activeStages > 0 ? candidate : null)
        } else {
            setSelectedWorkload(null)
        }
    }, [assignPjId, candidates])

    // Workload level helper
    const getWorkloadLevel = (activeStages) => {
        if (!activeStages || activeStages === 0) return null
        if (activeStages === 1) return { label: 'Sibuk', count: 1 }
        if (activeStages === 2) return { label: 'Puyeng', count: 2 }
        if (activeStages === 3) return { label: 'Vertigo', count: 3 }
        return { label: 'Bentar lagi tipes', count: activeStages }
    }

    // Archive confirm
    const [showArchiveConfirm, setShowArchiveConfirm] = useState(false)
    const [showArchiveProjectConfirm, setShowArchiveProjectConfirm] = useState(false)

    // Delete project confirm
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
    const [isDeleting, setIsDeleting] = useState(false)
    const [archiveStageIdx, setArchiveStageIdx] = useState(null)

    // Revision modal state
    const [showRevisionModal, setShowRevisionModal] = useState(false)
    const [revisionReason, setRevisionReason] = useState('')
    const [isSubmittingRevision, setIsSubmittingRevision] = useState(false)

    // Edit project modal
    const [showEditProjectModal, setShowEditProjectModal] = useState(false)
    const [editProjectFields, setEditProjectFields] = useState({})

    // Toast notifications
    const [toast, setToast] = useState({ open: false, message: '', type: 'success' })
    const showToast = (message, type = 'success') => setToast({ open: true, message, type })
    const closeToast = () => setToast(t => ({ ...t, open: false }))

    // Use a ref so the !project guard can read deletion status synchronously (before React re-renders)
    const isDeletingRef = useRef(false)

    // Fetch candidates from API for a stage — declared here (before early return) to satisfy Rules of Hooks
    const fetchCandidates = useCallback(async (stageId, setter, loadingSetter) => {
        loadingSetter(true)
        try {
            const data = await api.stages.getCandidates(stageId)
            setter(data.candidates || [])
        } catch (e) {
            console.error('Failed to fetch candidates:', e)
            setter([])
        } finally {
            loadingSetter(false)
        }
    }, [])

    if (!project) {
        if (isDeletingRef.current) {
            return (
                <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'white', zIndex: 999 }}>
                    <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>🗑️</div>
                    <h3 style={{ fontWeight: 700, fontSize: '1.1rem', color: '#0f172a' }}>Menghapus proyek...</h3>
                    <Toast message={toast.message} type={toast.type} open={toast.open} onClose={closeToast} />
                </div>
            )
        }
        return (
            <div className="card" style={{ maxWidth: '600px', margin: '2rem auto' }}>
                <div className="empty-state" style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                    <div className="empty-icon" style={{ fontSize: '3rem', marginBottom: '1rem' }}>🔍</div>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 800, marginBottom: '0.5rem' }}>Proyek tidak ditemukan / telah dihapus</h3>
                    <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem' }}>Proyek dengan ID "{id}" tidak ada.</p>
                    <button className="btn btn-primary" onClick={() => navigate('/admin/manajemen/proyek')}>Kembali ke Daftar Proyek</button>
                </div>
                <Toast message={toast.message} type={toast.type} open={toast.open} onClose={closeToast} />
            </div>
        )
    }


    // PJ lookup: use enriched pj relation from API, with fallback
    const pj = activeStage?.pjId ? (activeStage.pj ? { id: activeStage.pj.id, name: activeStage.pj.name, avatar: activeStage.pj.avatarInitials || activeStage.pj.name?.substring(0, 2).toUpperCase() } : { id: activeStage.pjId, name: activeStage.pj?.name || 'Tunggu Penugasan...', avatar: '??' }) : null
    
    // Collaborator / Co-PJ list lookup (bebas berapapun jumlahnya)
    const activeCoPjIds = (activeStage?.coPjIds && Array.isArray(activeStage.coPjIds) && activeStage.coPjIds.length > 0)
        ? activeStage.coPjIds.filter(id => id && id !== activeStage?.pjId)
        : (activeStage?.coPjId && activeStage.coPjId !== activeStage?.pjId ? [activeStage.coPjId] : [])
    
    const coPjList = activeCoPjIds.map((id, idx) => {
        if (activeStage?.coPjs && Array.isArray(activeStage.coPjs)) {
            const foundCo = activeStage.coPjs.find(u => u.id === id)
            if (foundCo) {
                return {
                    id: foundCo.id,
                    name: foundCo.name,
                    avatar: foundCo.avatarInitials || (foundCo.name ? foundCo.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '??')
                }
            }
        }
        if (activeStage?.coPj && activeStage.coPj.id === id) {
            return {
                id: activeStage.coPj.id,
                name: activeStage.coPj.name,
                avatar: activeStage.coPj.avatarInitials || (activeStage.coPj.name ? activeStage.coPj.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '??')
            }
        }
        const found = candidates.find(c => c.id === id)
        if (found) {
            return {
                id: found.id,
                name: found.name,
                avatar: found.avatarInitials || (found.name ? found.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '??')
            }
        }
        return {
            id,
            name: `Kolaborator ${idx + 1}`,
            avatar: '??'
        }
    })
    const coPj = coPjList[0] || null

    // isMyStage: true for the assigned PJ or any collaborator of the active stage (admin or user)
    const isMyStage = currentUser?.id === activeStage?.pjId || activeCoPjIds.includes(currentUser?.id)
    // Any user assigned to at least one stage of this project can edit/delete the project
    const isProjectPJ = stages.some(s => {
        const sCoPjIds = (s.coPjIds && Array.isArray(s.coPjIds)) ? s.coPjIds : (s.coPjId ? [s.coPjId] : [])
        return s.pjId === currentUser?.id || sCoPjIds.includes(currentUser?.id)
    })
    const isProjectCreator = currentUser?.id === project.createdBy;
    const canEditProject = isAdmin || isProjectCreator || isProjectPJ

    // --- Custom Role: PJ Sunting sebagai Reviewer Tata Letak Naskah ---
    const isTataLetakTerbitan = project.category === 'terbitan' && activeStage?.label === 'Tata Letak Naskah';
    const isTataLetakReviewer = isTataLetakTerbitan && stages.find(s => s.label === 'Penyuntingan')?.pjId === currentUser?.id;
    const canReviewStage = isReviewer || currentUser?.isReviewer === true || currentUser?.is_reviewer === true || currentUser?.role === 'reviewer' || isTataLetakReviewer || isAdmin;

    const catObj = categoriesMap?.[project.category] || CATEGORIES[project.category]
    const isFlexibleCategory = !['terbitan', 'medsos', 'keuangan'].includes(project.category) || catObj?.custom === true
    const isLainnya = isFlexibleCategory
    const isTerbitan = project.category === 'terbitan'
    const isSelfCompleteCategory = ['terbitan', 'medsos'].includes((project.category || '').toLowerCase())
    const normActiveLabel = (activeStage?.label || '').trim().toLowerCase()
    const isPerPageStage = isTerbitan && ['penyuntingan', 'tata letak naskah', 'terjemahkan', 'penyuntingan naskah terjemahan'].includes(normActiveLabel)
    const isPrelimOnlyMode = isTataLetakTerbitan && activeStage?.score === 5
    const matchedMasterStage = (() => {
        if (!activeStage || !catObj) return null
        const tStages = catObj?.typeStages?.[project.type] || []
        const mStages = catObj?.stages || []
        return [...tStages, ...mStages].find(m => m.label?.trim().toLowerCase() === normActiveLabel) || null
    })()
    const stagePerPageScore = (activeStage?.perPageScore !== null && activeStage?.perPageScore !== undefined)
        ? Number(activeStage.perPageScore)
        : Number(matchedMasterStage?.perPageScore || 0)
    const stagePageMultiplier = activeStage?.pageMultiplier
        ? Number(activeStage.pageMultiplier)
        : (Number(matchedMasterStage?.pageMultiplier || 10) || 10)
    const isScoreRuleUnlocked = activeStage?.scoreRuleUnlocked === true
    const savedStagePageCount = (activeStage?.pageCount !== null && activeStage?.pageCount !== undefined)
        ? Number(activeStage.pageCount)
        : 0
    const isQcOrTinjauanGatekeeper =
        (project.category === 'terbitan' && (normActiveLabel === 'kendali kualitas' || normActiveLabel === 'proofread')) ||
        (project.category === 'medsos' && normActiveLabel === 'tinjauan konten')
    const pendingPreviousRevisions = isQcOrTinjauanGatekeeper
        ? stages.filter(s => s.order < (activeStage?.order || 0) && s.status === 'revision')
        : []
    const previousStagesForRevision = isQcOrTinjauanGatekeeper
        ? stages.filter(s => {
            if (s.order >= (activeStage?.order || 0) || s.status === 'draft') return false
            if (project.category === 'terbitan' && normActiveLabel === 'kendali kualitas') {
                return ['tata letak naskah', 'desain sampul', 'pembuatan dummy'].includes((s.label || '').trim().toLowerCase())
            }
            if (project.category === 'terbitan' && normActiveLabel === 'proofread') {
                return (s.label || '').trim().toLowerCase() === 'penyuntingan'
            }
            return true
        })
        : []
    const masterChecklistItems = (() => {
        if (!activeStage || !catObj) return []
        const typeStages = catObj?.typeStages?.[project.type] || []
        const mainStages = catObj?.stages || []
        const matched = [...typeStages, ...mainStages].find(
            m => m.label?.trim().toLowerCase() === activeStage.label?.trim().toLowerCase()
        )
        return Array.isArray(matched?.checklistItems) ? matched.checklistItems : []
    })()
    const activeChecklist = (Array.isArray(activeStage?.checklist) && activeStage.checklist.length > 0)
        ? activeStage.checklist
        : masterChecklistItems.map((item, idx) => ({
            id: item.id || `chk-${activeStage?.id}-${idx}`,
            text: item.text || item.label || '',
            checked: false,
        }))
    const checkedChecklistCount = activeChecklist.filter(c => c.checked).length
    const isChecklistComplete = activeChecklist.length === 0 || checkedChecklistCount === activeChecklist.length
    const isUserReviewer = isReviewer || currentUser?.isReviewer === true || currentUser?.is_reviewer === true || currentUser?.role === 'reviewer'
    
    // Helper untuk mengecek apakah tahapan ini milik user yang login (sebagai PJ atau Kolaborator)
    const isUserStage = (stg) => {
        if (!currentUser?.id || !stg) return false
        const sCoPjIds = (stg.coPjIds && Array.isArray(stg.coPjIds)) ? stg.coPjIds : (stg.coPjId ? [stg.coPjId] : [])
        return stg.pjId === currentUser.id || sCoPjIds.includes(currentUser.id)
    }

    const myStagesCount = stages.filter(isUserStage).length
    const activeStagesCount = stages.filter(s => s.status !== 'done' && s.status !== 'archived').length
    const hasUnfinishedStages = activeStagesCount > 0
    const shouldCollapseCompleted = isCompletedCollapsed && hasUnfinishedStages

    const indexedStages = stages.map((stage, originalIdx) => ({ stage, originalIdx }))
    const tabFilteredStages = indexedStages.filter(({ stage }) => {
        if (stageFilter === 'my') return isUserStage(stage)
        if (stageFilter === 'active') return stage.status !== 'done' && stage.status !== 'archived'
        return true
    })
    const doneInTabCount = tabFilteredStages.filter(({ stage }) => stage.status === 'done' || stage.status === 'archived').length
    const visibleStages = tabFilteredStages.filter(({ stage }) => {
        if (shouldCollapseCompleted && (stage.status === 'done' || stage.status === 'archived')) {
            return false
        }
        return true
    })

    const canReorderStages = isFlexibleCategory && stages.length > 1 && (isAdmin || isUserReviewer || isProjectCreator || isProjectPJ) && project.status !== 'archived' && stageFilter === 'all' && !shouldCollapseCompleted
    // Kategori sequential dengan PJ berbeda per tahap (seperti Terbitan)
    const isSequentialPerPJ = ['terbitan'].includes(project.category)

    // Stage-specific detection for Terbitan
    const activeStageLabelNorm = (activeStage?.label || '').trim().toLowerCase()
    const isStageNip = isTerbitan && (activeStageLabelNorm.includes('nomor induk') || activeStageLabelNorm.includes('nip'))
    const isStageSampul = isTerbitan && activeStageLabelNorm.includes('sampul')
    const isStageIsbn = isTerbitan && (activeStageLabelNorm.includes('isbn') && !activeStageLabelNorm.includes('dummy'))
    const isStageDummyFinal = isTerbitan && activeStageLabelNorm.includes('dummy final')
    const isStageUploadSipena = isTerbitan && (
        activeStageLabelNorm.includes('unggah ke sipena') ||
        activeStageLabelNorm.includes('upload ke sipena') ||
        activeStageLabelNorm.includes('unggah sipena') ||
        activeStageLabelNorm.includes('input ke sipena')
    )

    // Aggregated publishing data from previous stages for Tahap 11
    const stageNip = stages.find(s => {
        const l = (s.label || '').toLowerCase()
        return l.includes('nomor induk') || l.includes('nip')
    })
    const stageSampul = stages.find(s => (s.label || '').toLowerCase().includes('sampul'))
    const stageIsbn = stages.find(s => {
        const l = (s.label || '').toLowerCase()
        return l.includes('isbn') && !l.includes('dummy')
    })
    const stageDummyFinal = stages.find(s => (s.label || '').toLowerCase().includes('dummy final'))
    const stagePenyuntingan = stages.find(s => (s.label || '').toLowerCase().includes('penyuntingan'))
    const stageTataLetak = stages.find(s => (s.label || '').toLowerCase().includes('tata letak'))

    const aggregatedNip = stageNip?.metadata?.nip || ''
    const aggregatedYear = stageNip?.metadata?.publishYear || new Date().getFullYear()
    const aggregatedCover = stageSampul?.metadata?.coverUrl || ''
    const aggregatedIsbnCetak = stageIsbn?.metadata?.isbnCetak || ''
    const aggregatedIsbnDigital = stageIsbn?.metadata?.isbnDigital || ''
    const aggregatedDummyPdf = stageDummyFinal?.metadata?.dummyPdfUrl || ''

    const editorName = stagePenyuntingan?.pj?.name || ''
    const layoutName = stageTataLetak?.pj?.name || ''
    const coverDesignerName = stageSampul?.pj?.name || ''

    // Sequential workflow check: can only edit stage if all previous stages are done
    const isSequential = catObj?.workflow === 'sequential'
    
    // Check if previous stages are done based on special Terbitan rules
    const checkPrevStagesDone = (idx) => {
        if (idx === 0) return true
        const stage = stages[idx]
        if (isTerbitan) {
            const normLabel = stage.label?.trim().toLowerCase() || ''
            const catCfg = categoriesMap?.[project.category]
            const masterPool = [
                ...(catCfg?.typeStages?.[project.type] || []),
                ...(catCfg?.stages || []),
            ]
            const masterStage = masterPool.find(ms => ms.label?.trim().toLowerCase() === normLabel)
            if (Array.isArray(masterStage?.dependsOn)) {
                if (masterStage.dependsOn.length > 0) {
                    const isDepDone = (depLabel, visited = new Set()) => {
                        const depNorm = depLabel?.trim().toLowerCase() || ''
                        if (!depNorm || visited.has(depNorm)) return true
                        const nextVisited = new Set(visited)
                        nextVisited.add(depNorm)

                        const found = stages.find(s => s.label?.trim().toLowerCase() === depNorm)
                        if (found) {
                            return found.status === 'done' || found.status === 'archived'
                        }

                        // Jika tahapan tidak ada di proyek (misal proyek lama sebelum tahapan kustom ditambahkan),
                        // telusuri dependsOn milik tahapan tersebut di masterPool secara transitif.
                        const depMaster = masterPool.find(ms => ms.label?.trim().toLowerCase() === depNorm)
                        if (Array.isArray(depMaster?.dependsOn) && depMaster.dependsOn.length > 0) {
                            return depMaster.dependsOn.every(subDep => isDepDone(subDep, nextVisited))
                        }
                        return true
                    }
                    return masterStage.dependsOn.every(depLabel => isDepDone(depLabel))
                }
                return idx === 0 ? true : (stages[idx - 1]?.status === 'done' || stages[idx - 1]?.status === 'archived')
            }

            const getStage = (keyword) => stages.find(s => s.label?.trim().toLowerCase().includes(keyword.toLowerCase()))
            const isDone = (keyword) => {
                const found = getStage(keyword)
                if (!found) return true
                return found.status === 'done' || found.status === 'archived'
            }

            if (normLabel.includes('kelengkapan naskah')) return true
            if (normLabel.includes('surat penerimaan terbitan')) return isDone('kelengkapan naskah')
            if (normLabel.includes('penyuntingan')) return isDone('kelengkapan naskah')
            if (normLabel.includes('tata letak naskah')) return isDone('penyuntingan')
            if (normLabel.includes('penginputan nomor induk') || normLabel.includes('nip')) return isDone('kelengkapan naskah')
            if (normLabel.includes('desain sampul')) return isDone('kelengkapan naskah')

            if (normLabel.includes('pembuatan dummy') && !normLabel.includes('final')) {
                return isDone('tata letak naskah') && isDone('desain sampul') && isDone('penyuntingan') && isDone('penginputan nomor induk')
            }
            if (normLabel.includes('kendali kualitas')) {
                return isDone('pembuatan dummy') && isDone('tata letak naskah') && isDone('desain sampul') && isDone('penyuntingan') && isDone('penginputan nomor induk') && isDone('surat penerimaan terbitan')
            }
            if (normLabel.includes('penerbitan isbn') || normLabel.includes('isbn')) {
                return isDone('kendali kualitas')
            }
            if (normLabel.includes('dummy final')) {
                return isDone('penerbitan isbn')
            }
            if (normLabel.includes('unggah ke sipena') || normLabel.includes('upload ke sipena') || normLabel.includes('unggah sipena')) {
                return isDone('penerbitan isbn') && isDone('kendali kualitas')
            }
            if (normLabel.includes('surat keterangan terbit')) {
                return isDone('unggah ke sipena')
            }
            if (normLabel.includes('serah terima karya')) {
                return isDone('unggah ke sipena')
            }

            return idx === 0 ? true : (stages[idx - 1]?.status === 'done' || stages[idx - 1]?.status === 'archived')
        }
        return stages.slice(0, idx).every(s => s.status === 'done' || s.status === 'archived')
    }
    const allPrevDone = checkPrevStagesDone(activeStageIdx)

    // isStageEditable: Terbitan juga mensyaratkan deadline sudah diisi
    // Untuk isSequentialPerPJ: PJ bisa edit jika statusnya active/revision dan tahapan sebelumnya done
    // (gerbang sekuensial dijaga admin via QC Approve yang mengaktifkan tahap berikutnya)
    const isRequiredDeadline = ['terbitan', 'medsos', 'keuangan'].includes(project.category)
    const deadlineMet = !isRequiredDeadline || !!activeStage?.deadline
    const isStageEditable = isMyStage && deadlineMet && activeStage?.status !== 'done' && activeStage?.status !== 'archived' && (
        isLainnya ||
        (isSequentialPerPJ
            ? ((activeStage?.status === 'active' || activeStage?.status === 'revision') && allPrevDone)
            : (activeStage?.status === 'active' || activeStage?.status === 'revision' || activeStage?.status === 'draft') && (!isSequential || allPrevDone)
        )
    )

    const parseLocalDate = (deadline) => {
        if (!deadline) return null
        if (typeof deadline === 'string') {
            const clean = deadline.includes('T') ? deadline.split('T')[0] : deadline
            const parts = clean.split('-').map(Number)
            if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
                return new Date(parts[0], parts[1] - 1, parts[2])
            }
        }
        const d = new Date(deadline)
        if (isNaN(d.getTime())) return null
        return new Date(d.getFullYear(), d.getMonth(), d.getDate())
    }

    const isOverdue = (stage) => {
        if (!stage?.deadline || stage.status === 'done' || stage.status === 'archived') return false
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const dl = parseLocalDate(stage.deadline)
        if (!dl) return false
        return today.getTime() > dl.getTime()
    }

    const calculateWorkingDaysDate = (startDate, days) => {
        const result = new Date(startDate)
        let added = 0
        while (added < days) {
            result.setDate(result.getDate() + 1)
            const day = result.getDay()
            if (day !== 0 && day !== 6) {
                added++
            }
        }
        const y = result.getFullYear()
        const m = String(result.getMonth() + 1).padStart(2, '0')
        const d = String(result.getDate()).padStart(2, '0')
        return `${y}-${m}-${d}`
    }

    const getStageDefaultHk = (label) => {
        const l = (label || '').toLowerCase()
        if (l.includes('penyuntingan') && !l.includes('terjemahan')) return 7
        if (l.includes('tata letak')) return 7
        if (l.includes('desain sampul')) return 5
        if (l.includes('terjemahkan')) return 14
        if (l.includes('penyuntingan naskah terjemahan')) return 7
        if (l.includes('penerbitan isbn') || l.includes('isbn')) return 3
        if (l.includes('kendali kualitas')) return 2
        if (l.includes('kelengkapan naskah') || l.includes('surat penerimaan') || l.includes('nip') || l.includes('nomor induk') || l.includes('dummy') || l.includes('unggah ke sipena') || l.includes('unggah sipena') || l.includes('keterangan terbit') || l.includes('serah terima')) return 1
        return 2
    }

    const formatDate = (iso) => {
        if (!iso) return '—'
        return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    }

    const formatDateTime = (iso) => {
        if (!iso) return '—'
        return new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    }

    const getDeadlineCountdown = (deadline) => {
        if (!deadline) return null
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        const dl = parseLocalDate(deadline)
        if (!dl) return null
        const diffMs = dl.getTime() - today.getTime()
        const diff = Math.round(diffMs / 86400000)
        if (diff < 0) return { text: `${Math.abs(diff)} hari terlambat`, overdue: true }
        if (diff === 0) return { text: 'Hari ini', overdue: false }
        return { text: `${diff} hari lagi`, overdue: false }
    }

    const getStatusBadge = (status) => {
        const map = {
            draft: 'badge-draft', active: 'badge-active', review: 'badge-review',
            revision: 'badge-revision', done: 'badge-done', archived: 'badge-archived'
        }
        return map[status] || 'badge-draft'
    }

    // Aset dan input tahapan (NIP, Cover, ISBN, Dummy PDF) hanya dapat diisi dan disimpan oleh PJ/Co-PJ bersangkutan saat tahapan aktif (sama halnya dengan ubah progress kerja)
    const canEditStageAsset = isMyStage && isStageEditable

    const handleSaveMetadata = async (newMeta, successMsg = 'Informasi berhasil disimpan!') => {
        if (!activeStage?.id) return
        if (!canEditStageAsset) {
            showToast('Hanya Penanggung Jawab (PJ) tahapan ini yang dapat mengisi atau mengubah data', 'error')
            return
        }
        try {
            const merged = { ...(activeStage.metadata || {}), ...newMeta }
            await updateStage(activeStage.id, { metadata: merged })
            showToast(successMsg, 'success')
        } catch (err) {
            console.error('Failed to save stage metadata:', err)
            showToast('Gagal menyimpan data: ' + (err.message || 'Terjadi kesalahan'), 'error')
        }
    }

    const handleCoverUpload = (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        if (!canEditStageAsset) {
            showToast('Hanya Penanggung Jawab (PJ) Desain Sampul yang dapat mengunggah file ini', 'error')
            e.target.value = ''
            return
        }
        if (!file.type.startsWith('image/')) {
            showToast('File sampul harus berformat gambar (.png, .jpg, .webp)', 'error')
            e.target.value = ''
            return
        }
        if (file.size > 5 * 1024 * 1024) {
            showToast('Ukuran file sampul maksimal 5 MB', 'error')
            e.target.value = ''
            return
        }

        const reader = new FileReader()
        reader.onload = () => {
            setCropModal({
                isOpen: true,
                imageSrc: reader.result,
                title: 'Sesuaikan & Potong Sampul Buku (3:4)',
                aspectRatio: 3 / 4,
                fileName: (file.name || 'cover').replace(/\.[^/.]+$/, "") + '-cropped.webp'
            })
        }
        reader.readAsDataURL(file)
        e.target.value = ''
    }

    const handleCropCoverConfirm = async (croppedFile) => {
        setIsUploadingAsset(true)
        try {
            const res = await api.uploads.uploadCover(croppedFile)
            if (res?.url) {
                await handleSaveMetadata({
                    coverUrl: res.url,
                    coverFileName: croppedFile.name || 'cover.webp'
                }, 'File sampul depan asli berhasil dipotong dan diunggah!')
            } else {
                throw new Error(res?.error || 'Gagal mengunggah gambar sampul')
            }
        } catch (err) {
            console.error('Upload cover failed:', err)
            showToast(err.message || 'Gagal mengunggah file sampul', 'error')
        } finally {
            setIsUploadingAsset(false)
            setCropModal(prev => ({ ...prev, isOpen: false, imageSrc: null }))
        }
    }

    const handleDummyPdfUpload = async (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        if (!canEditStageAsset) {
            showToast('Hanya Penanggung Jawab (PJ) Pembuatan Dummy Final yang dapat mengunggah file ini', 'error')
            e.target.value = ''
            return
        }
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
            showToast('File dummy final harus berformat PDF (.pdf)', 'error')
            e.target.value = ''
            return
        }
        if (file.size > 10 * 1024 * 1024) {
            showToast('Ukuran file dummy final maksimal 10 MB', 'error')
            e.target.value = ''
            return
        }

        setIsUploadingAsset(true)
        try {
            const res = await api.uploads.uploadDocument(file)
            if (res.url) {
                await handleSaveMetadata({
                    dummyPdfUrl: res.url,
                    dummyPdfFileName: file.name
                }, 'File Dummy Final PDF berhasil diunggah!')
            } else {
                throw new Error(res.error || 'Gagal mengunggah dokumen dummy')
            }
        } catch (err) {
            console.error('Upload dummy PDF failed:', err)
            showToast(err.message || 'Gagal mengunggah file dummy final', 'error')
        } finally {
            setIsUploadingAsset(false)
            e.target.value = ''
        }
    }

    // PJ: Update progress (local state only — requires save)
    const handleProgress = (progress) => {
        if (!isStageEditable) return // only PJ can change on editable stage
        if (activeStage.status === 'review' || activeStage.status === 'done' || activeStage.status === 'archived' || activeStage.proposalStatus === 'pending') return // locked
        setLocalProgress(progress)
    }

    // PJ: Save progress to backend
    const handleSaveProgress = () => {
        if (localProgress === null) return
        if (activeStage.status === 'review' || activeStage.status === 'done' || activeStage.status === 'archived' || activeStage.proposalStatus === 'pending') {
            showToast('Progress terkunci — usulan sedang dalam proses review', 'warning')
            return
        }
        const newStatus = (localProgress > 0 || !isSequential) ? 'active' : 'draft'
        updateStage(activeStage.id, { progress: localProgress, status: newStatus })
        setLocalProgress(null)
    }

    // PJ: Submit for review (with confirmation)
    const handleSubmitReview = () => {
        if (!isStageEditable) return
        if (!resultLink && !activeStage.resultLink) {
            showAlert({
                title: 'Tautan Wajib Diisi',
                message: 'Wajib mengisi Link Hasil Kerja sebelum mengajukan review!',
                type: 'warning'
            })
            return
        }
        updateStage(activeStage.id, {
            status: 'review',
            progress: 100,
            resultLink: resultLink || activeStage.resultLink
        })
        addNotification({
            type: 'review',
            title: 'Ajukan Review',
            message: `${currentUser.name} mengajukan review untuk tahap "${activeStage.label}" di proyek "${project.title}".`,
            projectId: project.id
        })
        setShowReviewConfirm(false)
        setLocalProgress(null)
    }

    // Helper bersama: aktivasi tahapan berikutnya (DAG Terbitan / sequential) + auto-archive jika tahap terakhir
    const activateNextStagesAndAutoArchive = async (completedStageId, successMessage = 'Tahapan berhasil diselesaikan!') => {
        // Untuk Terbitan & Medsos (atau non-admin), aktivasi tahapan berikutnya & pembaruan deadline
        // sudah ditangani langsung oleh backend di dalam transaksi StageService.updateStage (autoActivateStages)
        // sehingga tidak memicu 403 Forbidden saat PJ menyelesaikan tahap yang dilanjutkan ke PJ lain.
        if (isSelfCompleteCategory || !isAdmin) {
            await refreshData();
        } else if (isSequential) {
            const completedIdx = stages.findIndex(s => s.id === completedStageId);
            const nextDraft = stages.find((s, idx) => idx > completedIdx && s.status === 'draft');
            if (nextDraft) {
                const pjOverride = (!isSequentialPerPJ && project.singlePJ) ? activeStage.pjId : null;
                const isPastDeadline = nextDraft.deadline && isOverdue(nextDraft);
                const updatePayload = { status: 'active', ...(pjOverride ? { pjId: pjOverride } : {}) };
                if (!nextDraft.deadline || isPastDeadline) {
                    const hk = getStageDefaultHk(nextDraft.label);
                    updatePayload.deadline = calculateWorkingDaysDate(new Date(), hk);
                }
                await updateStage(nextDraft.id, updatePayload);
            }
        }

        const allOthersDone = stages.filter(s => s.id !== completedStageId && s.status !== 'done' && s.status !== 'archived').length === 0;
        if (allOthersDone && !isFlexibleCategory) {
            try {
                await api.projects.update(project.id, { status: 'archived' });
                showToast('Tahapan selesai. Proyek telah selesai sepenuhnya dan otomatis diarsipkan!', 'success');
            } catch (err) {
                console.error("Gagal mengarsipkan proyek otomatis", err);
                showToast('Tahapan selesai, namun gagal mengarsipkan proyek.', 'warning');
            }
        } else {
            showToast(successMessage, 'success');
        }
    };

    // Per-stage pageCount & score rule handlers
    const handleSaveStagePageCount = async () => {
        if (!activeStage || isSavingPageCount) return
        const parsed = parseInt(stagePageCountInput, 10)
        if (isNaN(parsed) || parsed < 1) {
            showToast('Jumlah halaman minimal 1 halaman!', 'error')
            return
        }
        setIsSavingPageCount(true)
        try {
            await updateStage(activeStage.id, { pageCount: parsed })
            showToast('Jumlah halaman & poin tahapan berhasil diperbarui!', 'success')
        } catch (e) {
            console.error(e)
            showToast(e.message || 'Gagal menyimpan jumlah halaman.', 'error')
        } finally {
            setIsSavingPageCount(false)
        }
    }

    const handleUnlockScoreRule = async () => {
        if (!activeStage || isUnlockingRule) return
        if (!unlockRuleReason.trim() || unlockRuleReason.trim().length < 3) {
            showToast('Alasan wajib diisi minimal 3 karakter!', 'error')
            return
        }
        setIsUnlockingRule(true)
        try {
            await api.stages.unlockScoreRule(activeStage.id, unlockRuleReason.trim())
            await refreshData()
            setRuleScoreInput(String(stagePerPageScore))
            setRuleMultiplierInput(String(stagePageMultiplier))
            setShowUnlockRuleModal(false)
            setUnlockRuleReason('')
            showToast('Kunci aturan skor dibuka! Alasan telah dicatat ke Catatan Proyek & Chat Admin/Reviewer.', 'success')
        } catch (e) {
            console.error(e)
            showToast(e.message || 'Gagal membuka kunci aturan skor.', 'error')
        } finally {
            setIsUnlockingRule(false)
        }
    }

    const handleSaveScoreRule = async () => {
        if (!activeStage || isSavingScoreRule) return
        const parsedScore = parseFloat(String(ruleScoreInput ?? stagePerPageScore).replace(',', '.'))
        const parsedMult = parseInt(String(ruleMultiplierInput ?? stagePageMultiplier), 10)
        if (isNaN(parsedScore) || parsedScore < 0) {
            showToast('Skor tidak valid!', 'error')
            return
        }
        if (isNaN(parsedMult) || parsedMult < 1) {
            showToast('Kelipatan halaman minimal 1!', 'error')
            return
        }
        setIsSavingScoreRule(true)
        try {
            await updateStage(activeStage.id, {
                perPageScore: parsedScore,
                pageMultiplier: parsedMult,
            })
            setRuleScoreInput(null)
            setRuleMultiplierInput(null)
            showToast('Aturan skor disimpan & kunci dikembalikan.', 'success')
        } catch (e) {
            console.error(e)
            showToast(e.message || 'Gagal menyimpan aturan skor.', 'error')
        } finally {
            setIsSavingScoreRule(false)
        }
    }

    // PJ (Terbitan & Medsos): Konfirmasi & simpan satu poin checklist
    const handleConfirmChecklistItem = async () => {
        if (!checklistConfirmItem || !activeStage || isSavingChecklist) return;
        setIsSavingChecklist(true);
        try {
            const nextChecklist = activeChecklist.map(item =>
                item.id === checklistConfirmItem.id
                    ? {
                        ...item,
                        checked: true,
                        checkedBy: currentUser?.id,
                        checkedByName: currentUser?.name || 'PJ',
                        checkedAt: new Date().toISOString(),
                    }
                    : item
            );
            await updateStage(activeStage.id, { checklist: nextChecklist });
            setChecklistConfirmItem(null);
            showToast('Poin checklist berhasil dikonfirmasi.', 'success');
        } catch (e) {
            console.error(e);
            showToast(e.message || 'Gagal menyimpan checklist.', 'error');
        } finally {
            setIsSavingChecklist(false);
        }
    };

    const handleUncheckChecklistItem = async (targetItem) => {
        if (!activeStage || isSavingChecklist) return;
        setIsSavingChecklist(true);
        try {
            const nextChecklist = activeChecklist.map(item =>
                item.id === targetItem.id ? { id: item.id, text: item.text, checked: false } : item
            );
            await updateStage(activeStage.id, { checklist: nextChecklist });
        } catch (e) {
            console.error(e);
            showToast('Gagal membatalkan centang checklist.', 'error');
        } finally {
            setIsSavingChecklist(false);
        }
    };

    // PJ (Terbitan & Medsos): Selesaikan tahapan langsung tanpa approval admin reviewer
    const handleCompleteStage = async () => {
        if (!activeStage || isCompletingStage) return;
        const finalLink = (resultLink !== null ? resultLink : activeStage.resultLink || '').trim();
        if (!finalLink) {
            showToast('Wajib mengisi dan menyimpan Link Hasil Kerja sebelum menyelesaikan tahapan!', 'error');
            return;
        }
        if (resultLink !== null && resultLink !== (activeStage.resultLink || '') && resultLink !== '') {
            showToast('Silakan klik "Simpan Link" terlebih dahulu agar link hasil kerja tersimpan!', 'warning');
            return;
        }
        if (!isChecklistComplete) {
            showToast('Harap centang seluruh poin checklist krusial terlebih dahulu!', 'error');
            return;
        }
        if (pendingPreviousRevisions.length > 0) {
            showToast(`Masih ada tahapan sebelumnya yang berstatus revisi (${pendingPreviousRevisions.map(s => s.label).join(', ')}).`, 'warning');
            return;
        }
        setIsCompletingStage(true);
        try {
            await updateStage(activeStage.id, {
                status: 'done',
                progress: 100,
                resultLink: finalLink,
                submittedAt: new Date().toISOString(),
            });
            await activateNextStagesAndAutoArchive(activeStage.id, 'Tahapan berhasil diselesaikan!');
            setLocalProgress(null);
        } catch (e) {
            console.error(e);
            showToast(e.message || 'Gagal menyelesaikan tahapan.', 'error');
        } finally {
            setIsCompletingStage(false);
        }
    };

    // Gatekeeper (Kendali Kualitas / Tinjauan Konten): Kembalikan tahapan sebelumnya untuk revisi
    const handleSendGatekeeperRevision = async () => {
        if (!activeStage || isSendingGatekeeperRev) return;
        if (!gatekeeperTargetStageId) {
            showToast('Pilih tahapan yang perlu direvisi!', 'error');
            return;
        }
        if (!gatekeeperRevReason.trim() || gatekeeperRevReason.trim().length < 3) {
            showToast('Catatan revisi wajib diisi (minimal 3 karakter)!', 'error');
            return;
        }
        setIsSendingGatekeeperRev(true);
        try {
            await api.stages.sendRevisionFromQc(activeStage.id, gatekeeperTargetStageId, gatekeeperRevReason.trim());
            await refreshData();
            setShowGatekeeperRevModal(false);
            setGatekeeperTargetStageId('');
            setGatekeeperRevReason('');
            showToast('Permintaan revisi berhasil dikirim ke PJ tahapan terkait!', 'success');
        } catch (e) {
            console.error(e);
            showToast(e.message || 'Gagal mengirim revisi.', 'error');
        } finally {
            setIsSendingGatekeeperRev(false);
        }
    };

    // Tata Letak (Terbitan): Ajukan Usulan ke PJ Penyuntingan
    const handleAjukanUsulan = async () => {
        if (!isChecklistComplete) {
            showToast('Harap centang semua poin checklist krusial sebelum mengajukan usulan!', 'error');
            return;
        }
        try {
            await updateStage(activeStage.id, { proposalStatus: 'pending', progress: 100 })
            setLocalProgress(100)
            showToast('Usulan berhasil diajukan ke PJ Penyuntingan!', 'success')
        } catch(e) {
            showToast('Gagal mengajukan usulan', 'error')
        }
    }

    const handleUsulanSubmit = async () => {
        try {
            if (usulanAction === 'accept') {
                if (!usulanConfirmed) {
                    showToast('Harap konfirmasi poin terlebih dahulu', 'error')
                    return
                }
                await updateStage(activeStage.id, {
                    status: 'done',
                    proposalStatus: 'accepted',
                    progress: 100,
                    score: Number(usulanScore)
                });
                await activateNextStagesAndAutoArchive(activeStage.id, 'Usulan diterima & tahap Tata Letak Naskah selesai!');
            } else if (usulanAction === 'revise') {
                if (!usulanNote.trim()) {
                    showToast('Catatan revisi tidak boleh kosong', 'error')
                    return
                }
                const existingNotes = Array.isArray(activeStage.notes) ? activeStage.notes : []
                await updateStage(activeStage.id, { 
                    status: 'revision',
                    proposalStatus: 'rejected',
                    revisionReason: usulanNote.trim(),
                    notes: [
                        ...existingNotes,
                        { from: currentUser?.name || 'PJ Penyuntingan', text: `[REVISI] ${usulanNote.trim()}`, time: new Date().toISOString() }
                    ]
                })
                showToast('Tahapan dikembalikan ke Penata Letak untuk direvisi.', 'success')
            }
            setShowUsulanModal(false)
            setUsulanNote('')
        } catch (e) {
            console.error('Failed to submit usulan:', e)
            showToast(e.message || 'Gagal memproses usulan', 'error')
        }
    }

    const handleApprove = async () => {
        if (isApprovingQc) return
        setIsApprovingQc(true)
        try {
            // 1. Mark current stage as done & simpan skor akhir secara permanen agar tidak berubah di masa depan
            console.log(`[handleApprove] activeStage.id=${activeStage.id}, qcScore=${qcScore}, typeof=${typeof qcScore}`)
            const cleanQcScore = typeof qcScore === 'string' ? (parseFloat(qcScore.replace(',', '.')) || 0) : (Number(qcScore) || 0)
            await updateStage(activeStage.id, { status: 'done', score: cleanQcScore })

            // 2. Activate next stage (only for sequential workflow)
            if (isSequential && nextStageIdx !== '' && stages[parseInt(nextStageIdx)]) {
                const targetIdx = parseInt(nextStageIdx)
                for (let i = activeStageIdx + 1; i < targetIdx; i++) {
                    if (stages[i] && stages[i].status !== 'done' && stages[i].status !== 'archived') {
                        await updateStage(stages[i].id, { status: 'done', progress: 100 })
                    }
                }
                const nextStage = stages[targetIdx]
                if (nextStage.status !== 'done' && nextStage.status !== 'archived') {
                    const pjId = nextPjId || (project.singlePJ ? activeStage.pjId : nextStage.pjId)
                    const deadline = nextDeadline || nextStage.deadline
                    await updateStage(nextStage.id, {
                        status: 'active',
                        ...(pjId ? { pjId } : {}),
                        ...(deadline ? { deadline } : {})
                    })
                }
                const allOthersDone = stages.filter(s => s.id !== activeStage.id && s.status !== 'done' && s.status !== 'archived').length === 0;
                if (allOthersDone && !isFlexibleCategory) {
                    await api.projects.update(project.id, { status: 'archived' }).catch(() => {});
                }
                showToast('Tahapan berhasil disetujui!', 'success');
            } else {
                await activateNextStagesAndAutoArchive(activeStage.id, 'Tahapan berhasil disetujui!');
            }

            addNotification({
                type: 'approved',
                title: 'Tahap Disetujui',
                message: `Tantawi menyetujui tahap "${activeStage.label}" di proyek "${project.title}".`,
                projectId: project.id
            })

            setShowQcModal(false)
            setNextStageIdx('')
            setNextPjId('')
            setNextDeadline('')
        } catch (e) {
            console.error(e)
            showToast(e.message || 'Gagal menyetujui tahapan.', 'error')
        } finally {
            setIsApprovingQc(false)
        }
    }

    // Admin: QC Revise
    const handleRevise = async () => {
        if (isApprovingQc) return
        if (!revisionNote.trim()) {
            showAlert({
                title: 'Catatan Revisi Wajib Diisi',
                message: 'Wajib mengisi catatan revisi sebelum mengirimkan permintaan perbaikan!',
                type: 'warning'
            })
            return
        }
        setIsApprovingQc(true)
        try {
            // First add the revision note via addNote API
            await addStageNote(activeStage.id, {
                from: currentUser.name,
                text: `[REVISI] ${revisionNote}`,
                time: new Date().toISOString()
            })
            // Then update status
            await updateStage(activeStage.id, {
                status: 'revision',
                proposalStatus: null,
                progress: 25
            })
            addNotification({
                type: 'revision',
                title: 'Direvisi',
                message: `Tantawi meminta revisi pada tahap "${activeStage.label}": ${revisionNote}`,
                projectId: project.id
            })
            setShowQcModal(false)
            setRevisionNote('')
            showToast('Permintaan revisi berhasil dikirim!', 'warning')
        } catch (e) {
            console.error(e)
            showToast(e.message || 'Gagal mengirim permintaan revisi.', 'error')
        } finally {
            setIsApprovingQc(false)
        }
    }

    // Save result link independently
    const handleSaveResultLink = async () => {
        if (!resultLink || !isStageEditable) return
        const updates = { resultLink }
        if (activeStage.status === 'draft') updates.status = 'active'
        await updateStage(activeStage.id, updates)
        setResultLink(null)
    }

    // Save stage deadline (Terbitan & lainnya) — PJ / admin sets deadline
    const handleSaveStageDeadline = async (stageId, stageIdx) => {
        const val = stageDeadlineInput[stageId]
        if (!val) return
        try {
            await updateStage(stageId, { deadline: val })
            setStageDeadlineInput(prev => { const c = { ...prev }; delete c[stageId]; return c })
            setStageDeadlineErrors(prev => { const c = { ...prev }; delete c[stageId]; return c })
            showToast('Deadline berhasil disimpan!', 'success')
        } catch { showToast('Gagal menyimpan deadline.', 'error') }
    }

    // Send note via dedicated addNote API
    const handleSendNote = async () => {
        if (!noteText.trim() && !noteAttachment) return
        try {
            setIsUploadingNote(true)
            let attachmentUrl = undefined
            
            if (noteAttachment) {
                const formData = new FormData()
                formData.append('attachment', noteAttachment)
                const uploadRes = await api.uploads.uploadFile(formData)
                attachmentUrl = uploadRes.url
            }

            await addStageNote(activeStage.id, {
                from: currentUser.name,
                text: noteText,
                time: new Date().toISOString(),
                ...(attachmentUrl ? { attachment: attachmentUrl } : {})
            })
            setNoteText('')
            setNoteAttachment(null)
        } catch (e) {
            console.error('Failed to send note:', e)
            showAlert({
                title: 'Gagal Mengirim Catatan',
                message: e?.message || 'Gagal mengirim catatan atau mengunggah file. Silakan coba kembali.',
                type: 'error'
            })
        } finally {
            setIsUploadingNote(false)
        }
    }

    const handleAttachmentChange = (e) => {
        if (e.target.files && e.target.files[0]) {
            setNoteAttachment(e.target.files[0])
        }
    }

    // Capture pasted images from clipboard
    const handlePasteImage = (e) => {
        const items = e.clipboardData?.items
        if (!items) return

        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const file = items[i].getAsFile()
                if (file) {
                    const renamedFile = new File([file], `screenshot_${Date.now()}.png`, { type: file.type })
                    setNoteAttachment(renamedFile)
                    showToast('Gambar dari clipboard berhasil dilampirkan!', 'success')
                    e.preventDefault()
                    break
                }
            }
        }
    }

    // Safely parse and render numbering, bulleting, and paragraphs
    const renderFormattedText = (text) => {
        if (!text) return null
        const lines = text.split('\n')
        const elements = []
        let currentList = null

        const pushCurrentList = () => {
            if (currentList) {
                const ListTag = currentList.type
                const style = {
                    listStyleType: currentList.type === 'ul' ? 'disc' : 'decimal',
                    margin: '0.25rem 0 0.25rem 1.25rem',
                    paddingLeft: '1rem',
                }
                elements.push(
                    <ListTag key={`list-${elements.length}`} style={style}>
                        {currentList.items.map((item, i) => (
                            <li key={i} style={{ marginBottom: '0.125rem' }}>{item}</li>
                        ))}
                    </ListTag>
                )
                currentList = null
            }
        }

        lines.forEach((line, idx) => {
            const trimmed = line.trim()
            if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                const content = line.substring(line.indexOf(trimmed.charAt(0)) + 2)
                if (currentList && currentList.type !== 'ul') {
                    pushCurrentList()
                }
                if (!currentList) {
                    currentList = { type: 'ul', items: [] }
                }
                currentList.items.push(content)
            } else if (/^\d+\.\s/.test(trimmed)) {
                const content = line.substring(line.indexOf('.') + 2)
                if (currentList && currentList.type !== 'ol') {
                    pushCurrentList()
                }
                if (!currentList) {
                    currentList = { type: 'ol', items: [] }
                }
                currentList.items.push(content)
            } else {
                pushCurrentList()
                elements.push(
                    <div key={idx} style={{ minHeight: '1.2em', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {line}
                    </div>
                )
            }
        })

        pushCurrentList()
        return elements
    }



    // Open assign modal → fetch candidates
    const openAssignModal = (idx) => {
        const stage = stages[idx]
        setAssignStageIdx(idx)
        setAssignPjId(stage?.pjId || '')
        const initCoPjIds = (stage?.coPjIds && Array.isArray(stage.coPjIds) && stage.coPjIds.length > 0)
            ? stage.coPjIds.filter(id => id && id !== stage?.pjId)
            : (stage?.coPjId && stage.coPjId !== stage?.pjId ? [stage.coPjId] : [])
        setAssignCoPjIds(initCoPjIds)
        setAssignCoPjId(initCoPjIds[0] || '')
        const dlVal = stage?.deadline ? (stage.deadline.includes('T') ? stage.deadline.split('T')[0] : stage.deadline) : ''
        setAssignDeadline(dlVal)
        setSelectedWorkload(null)
        setCandidates([])
        setShowAssignModal(true)
        setAssignScore(stage?.score || 0)
        if (stage?.id) {
            fetchCandidates(stage.id, setCandidates, setCandidatesLoading)
        }
    }

    // Handle PJ selection in assign modal → show workload if any
    const handleAssignPjSelect = (pjId) => {
        setAssignPjId(pjId)
        // Automatically remove new PJ from collaborators list if already selected
        setAssignCoPjIds(prev => prev.filter(id => id !== pjId))
        const candidate = candidates.find(c => c.id === pjId)
        setSelectedWorkload(candidate?.activeStages > 0 ? candidate : null)
    }

    // Handle PJ selection in QC next stage → show workload if any
    const handleNextPjSelect = (pjId) => {
        setNextPjId(pjId)
        const candidate = nextCandidates.find(c => c.id === pjId)
        setNextSelectedWorkload(candidate?.activeStages > 0 ? candidate : null)
    }

    // Admin: assign pending stage
    const handleAssignStage = () => {
        if (!assignPjId) return
        const stage = stages[assignStageIdx]
        const isFlexible = !['terbitan', 'medsos', 'keuangan'].includes(project.category)
        const cleanCoPjIds = Array.from(new Set(assignCoPjIds.filter(id => id && id !== assignPjId)))
        const parseDecimalScore = (val) => {
            if (val === undefined || val === null || val === '') return 0
            if (typeof val === 'number') return Math.max(0, val)
            const parsed = parseFloat(String(val).replace(',', '.'))
            return isNaN(parsed) ? 0 : Math.max(0, parsed)
        }
        updateStage(stage.id, {
            pjId: assignPjId,
            coPjIds: cleanCoPjIds,
            coPjId: cleanCoPjIds[0] || null,
            deadline: assignDeadline,
            ...(isFlexible ? { score: parseDecimalScore(assignScore) } : {})
        })
        setShowAssignModal(false)
        setAssignPjId('')
        setAssignCoPjIds([])
        setAssignCoPjId('')
        setAssignDeadline('')
        setAssignScore(0)
        setSelectedWorkload(null)
    }

    // Archive stage
    const handleArchive = () => {
        const stage = stages[archiveStageIdx]
        updateStage(stage.id, { status: 'archived' })
        setShowArchiveConfirm(false)
    }

    // Archive entire project
    const handleArchiveProject = async () => {
        try {
            // The backend updateProject will now automatically cascade the 'archived' status to all stages
            await updateProject(project.id, { status: 'archived' })

            setShowArchiveProjectConfirm(false)
            showToast('Proyek berhasil diarsipkan!', 'success')
        } catch (e) {
            console.error(e)
            showToast('Gagal mengarsipkan proyek', 'error')
        }
    }

    // Delete project handler
    const handleDeleteProject = async () => {
        // Set ref SYNCHRONOUSLY before any async — this ensures the !project guard
        // sees isDeletingRef.current === true in the very next re-render
        isDeletingRef.current = true
        setIsDeleting(true)
        setShowDeleteConfirm(false)
        try {
            await deleteProject(project.id)
            showToast('Proyek berhasil dihapus!', 'success')
            setTimeout(() => navigate('/admin/manajemen/proyek'), 1500)
        } catch (e) {
            showToast('Gagal menghapus proyek. Coba lagi.', 'error')
            isDeletingRef.current = false
            setIsDeleting(false)
        }
    }

    const handleDuplicateProject = async () => {
        if (!duplicateTitle.trim() || duplicateTitle.trim().length < 3) {
            showToast('Nama proyek minimal 3 karakter', 'error')
            return
        }
        setIsDuplicating(true)
        try {
            const newProject = await api.projects.duplicate(project.id, duplicateTitle.trim())
            showToast('Proyek berhasil disalin!', 'success')
            setShowDuplicateModal(false)
            refreshData().catch(() => {}) // Refresh daftar proyek di background
            setTimeout(() => navigate(`/admin/manajemen/proyek/${newProject.id}`), 800)
        } catch (e) {
            showToast('Gagal menyalin proyek. Coba lagi.', 'error')
        } finally {
            setIsDuplicating(false)
        }
    }

    const handleDeleteStage = async (stageId, e) => {
        e.stopPropagation()
        const ok = await showConfirm({
            title: 'Hapus Tahapan',
            message: 'Yakin ingin menghapus tahapan ini? Tindakan ini tidak dapat dibatalkan.',
            type: 'danger',
            confirmText: 'Ya, Hapus Tahapan'
        })
        if (!ok) return
        
        try {
            await api.stages.delete(stageId)
            await refreshData() // Refresh to reflect deletion
            if (selectedStageIdx !== null) setSelectedStageIdx(null)
            showToast('Tahapan berhasil dihapus.', 'success')
        } catch (error) {
            console.error('Failed to delete stage:', error)
            showAlert({ title: 'Gagal Menghapus', message: 'Gagal menghapus tahapan: ' + (error.message || 'Terjadi kesalahan'), type: 'error' })
        }
    }

    const handleSaveEditStage = async (stageId, e) => {
        e.stopPropagation()
        if (!editingStageLabel.trim()) return

        try {
            await updateStage(stageId, { label: editingStageLabel.trim() })
            setEditingStageId(null)
            setEditingStageLabel('')
            showToast('Nama tahapan berhasil diperbarui.', 'success')
        } catch (error) {
            console.error('Failed to update stage label:', error)
            showAlert({ title: 'Gagal Mengubah', message: 'Gagal mengubah nama tahapan: ' + (error.message || 'Terjadi kesalahan'), type: 'error' })
        }
    }

        const handleDragStart = (e, index) => {
        if (!canReorderStages || isReordering) return
        isDraggingRef.current = true
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(index))
        setDraggedStageIdx(index)
    }

    const handleDragOver = (e, index) => {
        if (!canReorderStages || isReordering) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        if (dragOverStageIdx !== index) {
            setDragOverStageIdx(index)
        }
    }

    const handleDragLeave = (e, index) => {
        // No-op
    }

    const handleDragEnd = () => {
        setTimeout(() => {
            isDraggingRef.current = false
        }, 100)
        setDraggedStageIdx(null)
        setDragOverStageIdx(null)
    }

    const handleDrop = async (e, targetIdx) => {
        if (!canReorderStages || isReordering) return
        e.preventDefault()
        const sourceIdx = draggedStageIdx
        setTimeout(() => {
            isDraggingRef.current = false
        }, 100)
        setDraggedStageIdx(null)
        setDragOverStageIdx(null)

        if (sourceIdx === null || sourceIdx === undefined || sourceIdx === targetIdx) {
            return
        }

        const currentActiveId = stages[activeStageIdx]?.id

        const newStages = [...stages]
        const [movedStage] = newStages.splice(sourceIdx, 1)
        newStages.splice(targetIdx, 0, movedStage)

        const newStageIds = newStages.map(s => s.id)

        // Keep active stage selection consistent
        if (currentActiveId) {
            const nextIdx = newStageIds.indexOf(currentActiveId)
            if (nextIdx !== -1) {
                setSelectedStageIdx(nextIdx)
            }
        }

        setIsReordering(true)
        try {
            await reorderStages(project.id, newStageIds)
            showToast('Urutan tahapan berhasil diperbarui', 'success')
        } catch (err) {
            console.error('Failed to reorder stages:', err)
            showToast(err.message || 'Gagal mengubah urutan tahapan', 'error')
        } finally {
            setIsReordering(false)
        }
    }

    // Pending stages for next selection
    const pendingStages = stages
        .map((s, idx) => ({ ...s, idx }))
        .filter(s => s.status === 'draft' && s.idx !== activeStageIdx)

    return (
        <div className="px-6 pt-5 pb-8 space-y-6">
            {/* ── Breadcrumb ───────────────────────────────────────────────────── */}
            <div>
            <nav className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 mb-5">
                <button onClick={() => navigate('/admin/manajemen/proyek')} className="hover:text-[#1c51a1] transition-colors">Proyek</button>
                <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                <span className="text-slate-600">Detail Proyek</span>
            </nav>

            {/* ── Banner Alert jika Proyek Berstatus Terarsip ───────────────────── */}
            {project.status === 'archived' && (
                <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-4 flex-wrap shadow-sm">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0 text-amber-700">
                            <span className="material-symbols-outlined text-[22px]">inventory_2</span>
                        </div>
                        <div>
                            <h4 className="font-bold text-amber-900 text-sm">📦 Proyek ini Berstatus Terarsip</h4>
                            <p className="text-xs text-amber-700 mt-0.5">Proyek ini sedang berada dalam arsip. Anda dapat mengaktifkannya kembali untuk melanjutkan pekerjaan atau menambah tahapan kerja baru.</p>
                        </div>
                    </div>
                    {canEditProject && (
                        <button
                            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 transition-all flex items-center gap-1.5 shadow-sm"
                            onClick={async () => {
                                const ok = await showConfirm({
                                    title: 'Aktifkan Kembali Proyek',
                                    message: `Aktifkan kembali proyek "${project.title}" ke daftar proyek aktif?`,
                                    type: 'info',
                                    confirmText: 'Ya, Aktifkan'
                                })
                                if (ok) {
                                    try {
                                        await updateProject(project.id, { status: 'active' });
                                        showToast('Proyek berhasil diaktifkan kembali!', 'success');
                                        if (refreshData) await refreshData();
                                    } catch (err) {
                                        showToast('Gagal mengaktifkan kembali proyek', 'error');
                                    }
                                }
                            }}
                        >
                            <span className="material-symbols-outlined text-[16px]">unarchive</span>
                            🔄 Aktifkan Kembali Proyek
                        </button>
                    )}
                </div>
            )}

            {/* ── Row 1: Badge + ID + Action buttons ────────────────────────── */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                {/* Left: category badge + project ID */}
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest"
                        style={{
                            background: project.category === 'terbitan' ? '#eef4fc' : project.category === 'keuangan' ? '#fffbeb' : project.category === 'medsos' ? '#ecfdf5' : '#f1f5f9',
                            color: project.category === 'terbitan' ? '#1c51a1' : project.category === 'keuangan' ? '#b45309' : project.category === 'medsos' ? '#059669' : '#64748b',
                        }}>
                        {project.categoryLabel || project.category}
                    </span>
                    <span className="text-xs font-bold font-mono text-slate-400 uppercase tracking-widest">{project.id}</span>
                </div>

                {/* Right: action buttons */}
                <div className="flex items-center gap-2 flex-wrap">
                    {project.gdriveLink && (
                        <a
                            href={project.gdriveLink} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
                        >
                            <span className="material-symbols-outlined text-[15px] text-slate-400">folder</span>
                            GDrive
                        </a>
                    )}
                    {catObj?.knowledgeBase && (
                        <a
                            href={catObj.knowledgeBase} target="_blank" rel="noopener noreferrer"
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
                        >
                            <span className="material-symbols-outlined text-[15px] text-slate-400">menu_book</span>
                            Pedoman
                        </a>
                    )}
                    {canEditProject && (
                        <button
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
                            onClick={() => {
                                setEditProjectFields({
                                    title: project.title || '',
                                    author: project.author || '',
                                    type: project.type || '',
                                    description: project.description || '',
                                    gdriveLink: project.gdriveLink || '',
                                    score: project.score || 0,
                                    pageCount: project.pageCount || 0,
                                })
                                setShowEditProjectModal(true)
                            }}
                        >
                            <span className="material-symbols-outlined text-[15px] text-slate-400">edit</span>
                            Edit
                        </button>
                    )}
                    {canEditProject && (
                        <button
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
                            onClick={() => {
                                setDuplicateTitle(`${project.title} — Salinan`)
                                setShowDuplicateModal(true)
                            }}
                            title="Salin proyek ini"
                        >
                            <span className="material-symbols-outlined text-[15px] text-slate-400">content_copy</span>
                            Salin
                        </button>
                    )}
                    {canEditProject && project.status !== 'archived' && (
                        <button
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all"
                            onClick={() => setShowArchiveProjectConfirm(true)}
                            title="Arsipkan proyek ini secara manual"
                        >
                            <span className="material-symbols-outlined text-[15px] text-slate-400">archive</span>
                            Arsipkan
                        </button>
                    )}
                    {canEditProject && (
                        <button
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-rose-500 hover:bg-rose-600 active:scale-95 transition-all"
                            onClick={() => setShowDeleteConfirm(true)}
                        >
                            Hapus Proyek
                        </button>
                    )}
                </div>
            </div>

            {/* ── Row 2: Title + Meta ─────────────────────────────────────────── */}
            <h1 className="text-2xl font-extrabold text-slate-900 leading-tight mb-2">
                {project.title}
            </h1>
            <div className="flex items-center gap-4 flex-wrap text-xs text-slate-400 font-medium mb-6">
                {project.author && (
                    <span className="flex items-center gap-1 font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                        <span className="material-symbols-outlined text-[14px] text-blue-600">person</span>
                        Penulis: {project.author}
                    </span>
                )}
                <span className="flex items-center gap-1">
                    <span className="material-symbols-outlined text-[14px]">calendar_today</span>
                    Dibuat: {project.createdAt ? new Date(project.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
                </span>
                {project.typeLabel && (
                    <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">label</span>
                        {project.typeLabel}
                    </span>
                )}
            </div>
        </div>

            {/* Main Grid: Pipeline + Active Stage */}
            <div className="detail-grid">
                {/* Left: Pipeline */}
                <div className="card timeline-card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem', flexShrink: 0 }}>
                        <div className="card-title" style={{ margin: 0 }}>Timeline Tahapan</div>
                        {isFlexibleCategory && stages.length > 1 && (isAdmin || isUserReviewer || isProjectCreator || isProjectPJ) && project.status !== 'archived' && (
                            canReorderStages ? (
                                <span 
                                    style={{ 
                                        fontSize: '0.7rem', 
                                        color: 'var(--text-muted)', 
                                        display: 'inline-flex', 
                                        alignItems: 'center', 
                                        gap: '3px',
                                        background: 'var(--surface-hover)',
                                        padding: '2px 8px',
                                        borderRadius: '12px',
                                        fontWeight: 500,
                                        userSelect: 'none'
                                    }}
                                    title="Anda dapat menahan dan menggeser tahapan untuk mengubah urutannya"
                                >
                                    <span className="material-symbols-outlined" style={{ fontSize: '13px' }}>drag_indicator</span>
                                    Geser Urutan
                                </span>
                            ) : (
                                <span 
                                    style={{ 
                                        fontSize: '0.68rem', 
                                        color: 'var(--text-muted)', 
                                        display: 'inline-flex', 
                                        alignItems: 'center', 
                                        gap: '2px',
                                        padding: '2px 6px',
                                        userSelect: 'none',
                                        opacity: 0.65
                                    }}
                                    title="Pindah ke tab 'Semua' dan buka tahapan selesai untuk mengubah urutan"
                                >
                                    Urutan Terkunci
                                </span>
                            )
                        )}
                    </div>

                    {/* Filter Tabs: Semua / Tugas Saya / Aktif */}
                    <div style={{ display: 'flex', gap: '4px', background: 'var(--surface-hover, #f1f5f9)', padding: '3px', borderRadius: '8px', marginBottom: '0.75rem', flexShrink: 0 }}>
                        <button
                            type="button"
                            onClick={() => setStageFilter('all')}
                            style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '5px',
                                padding: '5px 6px',
                                fontSize: '0.73rem',
                                fontWeight: stageFilter === 'all' ? 700 : 500,
                                color: stageFilter === 'all' ? 'var(--text-main, #0f172a)' : 'var(--text-muted, #64748b)',
                                background: stageFilter === 'all' ? 'var(--surface, #ffffff)' : 'transparent',
                                borderRadius: '6px',
                                border: stageFilter === 'all' ? '1px solid var(--border-color, #e2e8f0)' : '1px solid transparent',
                                boxShadow: stageFilter === 'all' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                            }}
                        >
                            <span>Semua</span>
                            <span style={{
                                fontSize: '0.68rem',
                                padding: '1px 5px',
                                borderRadius: '10px',
                                background: stageFilter === 'all' ? '#eff6ff' : 'rgba(148, 163, 184, 0.2)',
                                color: stageFilter === 'all' ? '#1d4ed8' : 'var(--text-muted, #64748b)',
                                fontWeight: 700
                            }}>
                                {stages.length}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setStageFilter('my')}
                            style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '5px',
                                padding: '5px 6px',
                                fontSize: '0.73rem',
                                fontWeight: stageFilter === 'my' ? 700 : 500,
                                color: stageFilter === 'my' ? 'var(--text-main, #0f172a)' : 'var(--text-muted, #64748b)',
                                background: stageFilter === 'my' ? 'var(--surface, #ffffff)' : 'transparent',
                                borderRadius: '6px',
                                border: stageFilter === 'my' ? '1px solid var(--border-color, #e2e8f0)' : '1px solid transparent',
                                boxShadow: stageFilter === 'my' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                            }}
                        >
                            <span>Tugas Saya</span>
                            <span style={{
                                fontSize: '0.68rem',
                                padding: '1px 5px',
                                borderRadius: '10px',
                                background: stageFilter === 'my' ? '#eff6ff' : 'rgba(148, 163, 184, 0.2)',
                                color: stageFilter === 'my' ? '#1d4ed8' : 'var(--text-muted, #64748b)',
                                fontWeight: 700
                            }}>
                                {myStagesCount}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setStageFilter('active')}
                            style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '5px',
                                padding: '5px 6px',
                                fontSize: '0.73rem',
                                fontWeight: stageFilter === 'active' ? 700 : 500,
                                color: stageFilter === 'active' ? 'var(--text-main, #0f172a)' : 'var(--text-muted, #64748b)',
                                background: stageFilter === 'active' ? 'var(--surface, #ffffff)' : 'transparent',
                                borderRadius: '6px',
                                border: stageFilter === 'active' ? '1px solid var(--border-color, #e2e8f0)' : '1px solid transparent',
                                boxShadow: stageFilter === 'active' ? '0 1px 2px rgba(0,0,0,0.05)' : 'none',
                                cursor: 'pointer',
                                transition: 'all 0.15s ease'
                            }}
                        >
                            <span>Aktif</span>
                            <span style={{
                                fontSize: '0.68rem',
                                padding: '1px 5px',
                                borderRadius: '10px',
                                background: stageFilter === 'active' ? '#eff6ff' : 'rgba(148, 163, 184, 0.2)',
                                color: stageFilter === 'active' ? '#1d4ed8' : 'var(--text-muted, #64748b)',
                                fontWeight: 700
                            }}>
                                {activeStagesCount}
                            </span>
                        </button>
                    </div>

                    <div className="timeline-pipeline-scroll custom-scrollbar">
                        <div className="pipeline">
                            {/* Bar Lipat Tahapan Selesai */}
                            {doneInTabCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setIsCompletedCollapsed(prev => !prev)}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        width: '100%',
                                        padding: '7px 10px',
                                        background: shouldCollapseCompleted ? 'var(--surface-hover, #f8fafc)' : 'transparent',
                                        border: '1px solid var(--border-color, #e2e8f0)',
                                        borderRadius: '8px',
                                        marginBottom: '8px',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease'
                                    }}
                                >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <span className="material-symbols-outlined" style={{ fontSize: '16px', color: 'var(--success, #16a34a)' }}>
                                            check_circle
                                        </span>
                                        <span style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-body, #334155)' }}>
                                            {doneInTabCount} Tahapan Selesai
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '2px', fontSize: '0.68rem', color: 'var(--text-muted, #64748b)' }}>
                                        <span>{shouldCollapseCompleted ? 'Tampilkan' : 'Sembunyikan'}</span>
                                        <span className="material-symbols-outlined" style={{ fontSize: '15px' }}>
                                            {shouldCollapseCompleted ? 'expand_more' : 'expand_less'}
                                        </span>
                                    </div>
                                </button>
                            )}

                            {visibleStages.length === 0 ? (
                                <div style={{ padding: '24px 12px', textAlign: 'center', color: '#64748b' }}>
                                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--surface-hover, #f1f5f9)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px' }}>
                                        <span className="material-symbols-outlined" style={{ fontSize: '18px', color: '#94a3b8' }}>
                                            {stageFilter === 'my' ? 'person' : 'check'}
                                        </span>
                                    </div>
                                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-body, #334155)' }}>
                                        {stageFilter === 'my' ? 'Tidak Ada Tugas untuk Anda' : 'Tidak Ada Tahapan'}
                                    </div>
                                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
                                        {stageFilter === 'my' 
                                            ? 'Anda belum ditugaskan pada tahapan di proyek ini' 
                                            : 'Semua tahapan yang disaring telah selesai atau tidak tersedia'}
                                    </div>
                                    {stageFilter !== 'all' && (
                                        <button
                                            type="button"
                                            onClick={() => setStageFilter('all')}
                                            style={{
                                                marginTop: '8px',
                                                padding: '4px 10px',
                                                fontSize: '0.7rem',
                                                fontWeight: 600,
                                                color: '#1d4ed8',
                                                background: '#eff6ff',
                                                border: 'none',
                                                borderRadius: '6px',
                                                cursor: 'pointer'
                                            }}
                                        >
                                            Lihat Semua
                                        </button>
                                    )}
                                </div>
                            ) : (
                                visibleStages.map(({ stage, originalIdx: idx }) => {
                            const stagePJ = stage.pj || null
                            const overdue = isOverdue(stage)
                            const isDragging = draggedStageIdx === idx
                            const isOver = dragOverStageIdx === idx && draggedStageIdx !== null && draggedStageIdx !== idx
                            const isOverBelow = isOver && draggedStageIdx < idx
                            const isOverAbove = isOver && draggedStageIdx > idx

                            return (
                                <div
                                    key={stage.id}
                                    ref={idx === activeStageIdx ? activeStageItemRef : null}
                                    className={`pipeline-stage ${isDragging ? 'dragging' : ''}`}
                                    draggable={canReorderStages && editingStageId !== stage.id}
                                    onDragStart={(e) => handleDragStart(e, idx)}
                                    onDragOver={(e) => handleDragOver(e, idx)}
                                    onDragLeave={(e) => handleDragLeave(e, idx)}
                                    onDrop={(e) => handleDrop(e, idx)}
                                    onDragEnd={handleDragEnd}
                                    onClick={() => {
                                        if (!isDraggingRef.current) {
                                            setSelectedStageIdx(idx)
                                        }
                                    }}
                                    style={{
                                        background: isOver 
                                            ? 'rgba(59, 130, 246, 0.08)' 
                                            : idx === (selectedStageIdx !== null ? selectedStageIdx : activeStageIdx) 
                                                ? 'var(--surface-hover)' 
                                                : undefined,
                                        borderRadius: 'var(--radius)',
                                        paddingLeft: '0.5rem',
                                        paddingRight: '0.5rem',
                                        opacity: isDragging ? 0.35 : 1,
                                        borderTop: isOverAbove ? '2px solid var(--primary)' : undefined,
                                        borderBottom: isOverBelow ? '2px solid var(--primary)' : undefined,
                                        borderLeft: isOver ? undefined : isUserStage(stage) && stage.status !== 'done' && stage.status !== 'archived' ? '3.5px solid #2563eb' : undefined,
                                        boxShadow: isOverAbove 
                                            ? '0 -3px 6px -2px rgba(59, 130, 246, 0.4)' 
                                            : isOverBelow 
                                                ? '0 3px 6px -2px rgba(59, 130, 246, 0.4)' 
                                                : undefined,
                                        transition: 'background 0.15s ease, opacity 0.15s ease, border 0.15s ease',
                                        cursor: canReorderStages ? (isDragging ? 'grabbing' : 'grab') : 'pointer',
                                    }}
                                >
                                    <div className={`stage-dot ${stage.status === 'archived' ? 'done' : stage.status}`}>
                                        {stage.status === 'done' || stage.status === 'archived' ? '✓' : idx + 1}
                                    </div>
                                    <div className="stage-info">
                                        <div className="stage-name" style={{ color: overdue ? 'var(--danger)' : undefined, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                                            {editingStageId === stage.id ? (
                                                <div style={{ display: 'flex', gap: '0.25rem', width: '100%', alignItems: 'center' }} onClick={e => e.stopPropagation()} onDragStart={e => e.stopPropagation()}>
                                                    <input 
                                                        type="text" 
                                                        value={editingStageLabel} 
                                                        onChange={e => setEditingStageLabel(e.target.value)} 
                                                        style={{ flex: 1, fontSize: '0.8rem', padding: '0.15rem 0.25rem', border: '1px solid var(--border-color)', borderRadius: '4px' }}
                                                        autoFocus
                                                        onKeyDown={e => {
                                                            if (e.key === 'Enter') handleSaveEditStage(stage.id, e)
                                                            if (e.key === 'Escape') setEditingStageId(null)
                                                        }}
                                                    />
                                                    <button className="btn btn-sm" style={{ padding: '0.15rem 0.35rem', background: 'var(--primary)', color: 'white' }} onClick={(e) => handleSaveEditStage(stage.id, e)}>✓</button>
                                                    <button className="btn btn-ghost btn-sm" style={{ padding: '0.15rem 0.35rem' }} onClick={() => setEditingStageId(null)}>✕</button>
                                                </div>
                                            ) : (
                                                <>
                                                    <span style={{ flex: 1, wordBreak: 'break-word' }}>
                                                        {overdue && '! '}{stage.label}
                                                    </span>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }} onClick={e => e.stopPropagation()}>
                                                        {isFlexibleCategory && (isAdmin || isProjectCreator || (stage.pjId === currentUser?.id)) && stage.status !== 'archived' && (
                                                            <>
                                                                <button 
                                                                    className="btn btn-ghost btn-sm" 
                                                                    style={{ padding: '0.15rem', color: 'var(--primary)', fontSize: '0.7rem' }}
                                                                    title="Ubah Nama"
                                                                    draggable={false}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation()
                                                                        setEditingStageId(stage.id)
                                                                        setEditingStageLabel(stage.label)
                                                                    }}
                                                                >
                                                                    ✎
                                                                </button>
                                                                <button 
                                                                    className="btn btn-ghost btn-sm" 
                                                                    style={{ padding: '0.15rem', color: 'var(--danger)', fontSize: '0.7rem' }}
                                                                    title="Hapus Tahapan"
                                                                    draggable={false}
                                                                    onClick={(e) => handleDeleteStage(stage.id, e)}
                                                                >
                                                                    🗑️
                                                                </button>
                                                            </>
                                                        )}
                                                        {canReorderStages && (
                                                            <span 
                                                                className="material-symbols-outlined" 
                                                                title="Tahan dan geser untuk ubah urutan"
                                                                style={{ 
                                                                    fontSize: '18px', 
                                                                    color: 'var(--text-muted)', 
                                                                    cursor: 'grab', 
                                                                    userSelect: 'none',
                                                                    opacity: 0.6,
                                                                    padding: '0.15rem 0.25rem',
                                                                    borderRadius: '4px',
                                                                    display: 'inline-flex',
                                                                    alignItems: 'center'
                                                                }}
                                                                onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.color = 'var(--primary)'; }}
                                                                onMouseLeave={e => { e.currentTarget.style.opacity = '0.6'; e.currentTarget.style.color = 'var(--text-muted)'; }}
                                                            >
                                                                drag_indicator
                                                            </span>
                                                        )}
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                        <div className="stage-meta">
                                            {isUserStage(stage) && (
                                                <span style={{ 
                                                    fontSize: '0.62rem', 
                                                    background: '#eff6ff', 
                                                    color: '#1d4ed8', 
                                                    padding: '1px 5px', 
                                                    borderRadius: '4px', 
                                                    fontWeight: 700, 
                                                    marginRight: '6px',
                                                    display: 'inline-block' 
                                                }}>
                                                    Tugas Anda
                                                </span>
                                            )}
                                            {stage.pj ? `PJ: ${stage.pj.name}` : (stage.pjId ? 'PJ: Personil Terpilih' : 'Belum ditugaskan')}
                                            {(() => {
                                                const cIds = (stage.coPjIds && Array.isArray(stage.coPjIds) && stage.coPjIds.length > 0)
                                                    ? stage.coPjIds.filter(id => id && id !== stage.pjId)
                                                    : (stage.coPjId && stage.coPjId !== stage.pjId ? [stage.coPjId] : []);
                                                if (cIds.length === 1) return ` + 1 Kolaborator`;
                                                if (cIds.length > 1) return ` + ${cIds.length} Kolaborator`;
                                                return '';
                                            })()}
                                            {stage.deadline ? ` • ${formatDate(stage.deadline)}` : ''}
                                            {` • ${getStageDynamicScore(project, stage, categoriesMap)} Poin`}
                                        </div>
                                        {/* Inline deadline warning for PJ or admin */}
                                        {isRequiredDeadline && !stage.deadline && stage.status !== 'done' && stage.status !== 'archived' && (stage.pjId === currentUser?.id || isAdmin) && (
                                            <div style={{ marginTop: '0.35rem' }} onClick={e => e.stopPropagation()}>
                                                <div style={{ color: '#c0152f', fontSize: '0.7rem', fontWeight: 700, marginBottom: '0.2rem' }}>⚠ Deadline belum diisi</div>
                                                <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <input type="date" style={{ fontSize: '0.7rem', padding: '0.15rem 0.35rem', border: '1.5px solid #e02442', borderRadius: '4px' }}
                                                        value={stageDeadlineInput[stage.id] || ''}
                                                        onChange={e => setStageDeadlineInput(p => ({ ...p, [stage.id]: e.target.value }))}
                                                    />
                                                    <button className="btn btn-sm" style={{ fontSize: '0.65rem', padding: '0.15rem 0.5rem', background: '#c0152f', color: '#fff', border: 'none', borderRadius: '4px' }}
                                                        disabled={!stageDeadlineInput[stage.id]}
                                                        onClick={e => { e.stopPropagation(); handleSaveStageDeadline(stage.id, idx) }}
                                                    >Simpan</button>
                                                </div>
                                                {stageDeadlineErrors[stage.id] && <div style={{ fontSize: '0.65rem', color: '#c0152f', marginTop: '0.15rem' }}>{stageDeadlineErrors[stage.id]}</div>}
                                            </div>
                                        )}
                                        {/* Deadline Input / Edit */}
                                        {stage.deadline && (
                                            <div style={{ fontSize: '0.7rem', color: isOverdue(stage) ? '#c0152f' : 'var(--text-body)', marginTop: '0.125rem', display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                                                <span>Deadline: {formatDate(stage.deadline)} {isOverdue(stage) && `(${getDeadlineCountdown(stage.deadline)?.text})`}</span>
                                            </div>
                                        )}
                                        {/* Clickable result link */}
                                        {stage.resultLink && (
                                            <a
                                                href={stage.resultLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                onClick={(e) => e.stopPropagation()}
                                                style={{ fontSize: '0.7rem', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.125rem' }}
                                            >
                                                Hasil Kerja ↗
                                            </a>
                                        )}
                                        {/* Assign PJ — Admin, Project Creator, or PJ of this stage */}
                                        {(isAdmin || isProjectCreator || isLainnya || (isProjectPJ && stage.pjId === currentUser?.id)) && !stage.pjId && stage.status !== 'done' && stage.status !== 'archived' && (
                                            <button
                                                className="btn btn-primary btn-sm"
                                                style={{ marginTop: '0.25rem', fontSize: '0.7rem' }}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    openAssignModal(idx)
                                                }}
                                            >
                                                + Assign PJ & Deadline
                                            </button>
                                        )}
                                        {/* Reassign PJ — Admin, Project Creator, or PJ of this stage */}
                                        {(isAdmin || isProjectCreator || isLainnya || (isProjectPJ && stage.pjId === currentUser?.id)) && stage.pjId && stage.status !== 'done' && stage.status !== 'archived' && (
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ marginTop: '0.25rem', fontSize: '0.7rem', color: 'var(--primary)' }}
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        openAssignModal(idx)
                                                    }}
                                                >
                                                    Ubah PJ / Deadline
                                                </button>
                                            )}
                                        {/* Archive button — on LAST stage when ALL stages are done, NOT yet archived, visible to admin + user */}
                                        {idx === stages.length - 1 && stage.status === 'done' && stages.every(s => s.status === 'done' || s.status === 'archived') && project.status !== 'archived' && (
                                            <button
                                                className="btn btn-ghost btn-sm"
                                                style={{ marginTop: '0.25rem', fontSize: '0.7rem', color: 'var(--success)' }}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    setShowArchiveProjectConfirm(true)
                                                }}
                                            >
                                                📦 Arsipkan Proyek
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        })
                    )}
                    </div>

                    {/* Add stage button for lainnya — accessible to both admin and user */}
                    {isFlexibleCategory && project.status !== 'archived' && (
                        <div style={{ marginTop: '0.75rem' }}>
                            {showAddStage ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                                    <div>
                                        <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>Nama Tahapan *</label>
                                        <input
                                            type="text"
                                            value={newStageName}
                                            onChange={e => setNewStageName(e.target.value)}
                                            placeholder="Contoh: Desain Banner..."
                                            style={{ width: '100%', fontSize: '0.8rem', padding: '0.4rem 0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                                            autoFocus
                                        />
                                    </div>
                                    <div>
                                        <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>
                                            Deskripsi Pekerjaan <span style={{ fontWeight: 400, color: '#94a3b8' }}>(Opsional)</span>
                                        </label>
                                        <textarea
                                            rows={2}
                                            value={newStageDescription}
                                            onChange={e => setNewStageDescription(e.target.value)}
                                            placeholder="Rincian instruksi atau tugas..."
                                            style={{ width: '100%', fontSize: '0.8rem', padding: '0.4rem 0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', resize: 'vertical' }}
                                        />
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem', marginTop: '0.25rem' }}>
                                        <button 
                                            type="button" 
                                            className="btn btn-ghost btn-sm" 
                                            onClick={() => { setShowAddStage(false); setNewStageName(''); setNewStageDescription('') }}
                                            style={{ fontSize: '0.75rem' }}
                                        >
                                            Batal
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            disabled={!newStageName.trim()}
                                            onClick={async () => {
                                                await createStage({
                                                    projectId: project.id,
                                                    label: newStageName.trim(),
                                                    description: newStageDescription.trim() || null,
                                                    order: stages.length + 1
                                                })
                                                setNewStageName('')
                                                setNewStageDescription('')
                                                setShowAddStage(false)
                                            }}
                                            style={{ fontSize: '0.75rem' }}
                                        >
                                            Simpan Tahapan
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <button
                                    className="btn btn-outline btn-sm"
                                    style={{ width: '100%', gap: '0.4rem' }}
                                    onClick={() => setShowAddStage(true)}
                                >
                                    <span className="material-symbols-outlined text-[16px]">add</span>
                                    Tambah Tahapan
                                </button>
                            )}
                        </div>
                    )}

                    {/* Semua Tahapan Selesai — summary action area */}
                    {project.status !== 'archived' && stages.length > 0 && (() => {
                        const totalStages = stages.length
                        const doneStages = stages.filter(s => s.status === 'done' || s.status === 'archived').length
                        const pendingStages = stages.filter(s => s.status !== 'done' && s.status !== 'archived')
                        const allDone = doneStages === totalStages

                        if (allDone) {
                            return (
                                <div style={{ marginTop: '1rem', padding: '1.25rem 1rem', borderRadius: '16px', background: '#ecfdf5', border: '1.5px solid #a7f3d0', textAlign: 'center', boxShadow: '0 4px 12px rgba(16, 185, 129, 0.08)' }}>
                                    <div style={{ width: '40px', height: '40px', margin: '0 auto 0.75rem', borderRadius: '50%', background: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669' }}>
                                        <span className="material-symbols-outlined text-[24px]">check_circle</span>
                                    </div>
                                    <p style={{ fontWeight: 800, fontSize: '0.95rem', color: '#065f46', marginBottom: '0.35rem' }}>Semua Tahapan Terbuka Sudah Disetujui</p>
                                    <p style={{ fontSize: '0.78rem', color: '#047857', marginBottom: '1.25rem', lineHeight: 1.45 }}>
                                        {isFlexibleCategory
                                            ? 'Apakah seluruh pekerjaan proyek ini sudah selesai dan siap diarsipkan, atau masih ada tahapan kerja yang ingin ditambahkan?'
                                            : 'Seluruh tahapan kerja pada proyek ini telah selesai. Proyek siap untuk diarsipkan.'}
                                    </p>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                        <button
                                            className="btn btn-success btn-sm"
                                            onClick={() => setShowArchiveProjectConfirm(true)}
                                            style={{ fontWeight: 700, padding: '0.55rem 1.1rem', fontSize: '0.82rem', width: '100%', justifyContent: 'center', gap: '0.4rem' }}
                                        >
                                            <span className="material-symbols-outlined text-[16px]">archive</span>
                                            Arsipkan Proyek
                                        </button>
                                        {isFlexibleCategory && (
                                            <button
                                                className="btn btn-outline btn-sm"
                                                onClick={() => setShowAddStage(true)}
                                                style={{ fontWeight: 700, background: '#ffffff', borderColor: '#10b981', color: '#047857', padding: '0.55rem 1.1rem', fontSize: '0.82rem', width: '100%', justifyContent: 'center', gap: '0.4rem' }}
                                            >
                                                <span className="material-symbols-outlined text-[16px]">add</span>
                                                Tambah Tahapan Kerja
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )
                        } else {
                            return (
                                <div style={{ marginTop: '1rem', padding: '0.75rem 1rem', borderRadius: '12px', background: '#fffbeb', border: '1px solid #fcd34d' }}>
                                    <p style={{ fontWeight: 700, fontSize: '0.8rem', color: '#92400e', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                        <span className="material-symbols-outlined text-[16px] text-amber-600">warning</span>
                                        Ada Tahapan yang Belum Selesai
                                    </p>
                                    <p style={{ fontSize: '0.75rem', color: '#78350f' }}>
                                        {pendingStages.length} tahapan masih berstatus <strong>{pendingStages.map(s => s.label).join(', ')}</strong>. Selesaikan semua tahapan terlebih dahulu.
                                    </p>
                                    <p style={{ fontSize: '0.7rem', color: '#b45309', marginTop: '0.35rem' }}>{doneStages}/{totalStages} tahap selesai</p>
                                </div>
                            )
                        }
                    })()}
                    </div>{/* end: timeline-pipeline-scroll */}
                </div>{/* end: left column stage list */}

                {/* Right: Active Stage Detail */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minWidth: 0 }}>
                    {activeStage && (
                        <div className="card">
                            {/* lock banner ketika PJ belum isi deadline */}
                            {isRequiredDeadline && isMyStage && !activeStage.deadline && activeStage.status !== 'done' && activeStage.status !== 'archived' && (
                                <div style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius)', background: 'linear-gradient(135deg,#fff1f2,#ffe4e6)', border: '1.5px solid #fca5a5', marginBottom: '1rem', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '1.1rem' }}>🔒</span>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: '0.85rem', color: '#991b1b', marginBottom: '0.1rem' }}>Deadline Belum Diisi</p>
                                        <p style={{ fontSize: '0.75rem', color: '#b91c1c' }}>Isi deadline terlebih dahulu pada timeline tahapan (kiri) untuk mulai mengerjakan.</p>
                                    </div>
                                </div>
                            )}

                            {/* Sequential: lock banner ketika tahapan sebelumnya belum selesai */}
                            {isSequential && isMyStage && !allPrevDone && activeStage.status !== 'done' && activeStage.status !== 'archived' && (
                                <div style={{ padding: '0.75rem 1rem', borderRadius: 'var(--radius)', background: 'linear-gradient(135deg,#fffbeb,#fef3c7)', border: '1.5px solid #fcd34d', marginBottom: '1rem', display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '1.1rem' }}>⏳</span>
                                    <div>
                                        <p style={{ fontWeight: 700, fontSize: '0.85rem', color: '#b45309', marginBottom: '0.1rem' }}>Menunggu Tahap Sebelumnya</p>
                                        <p style={{ fontSize: '0.75rem', color: '#92400e' }}>Anda belum bisa mengubah progres pada tahap ini karena tahapan sebelumnya belum selesai dikerjakan.</p>
                                    </div>
                                </div>
                            )}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                                <div>
                                    <div className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                        <span>{activeStage.label}</span>
                                        <span className="badge badge-outline" style={{ fontSize: '0.65rem', border: '1px solid var(--primary)', color: 'var(--primary)', fontWeight: 800 }}>
                                            ⭐ {getStageDynamicScore(project, activeStage, categoriesMap)} Poin
                                        </span>
                                        {coPjList.length > 0 && (() => {
                                            const totalPts = getStageDynamicScore(project, activeStage, categoriesMap);
                                            const perPerson = Math.round((totalPts / (1 + coPjList.length)) * 100) / 100;
                                            return (
                                                <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>
                                                    (dibagi rata: {perPerson} poin / orang)
                                                </span>
                                            );
                                        })()}
                                    </div>
                                    <div className="card-subtitle">Tahap {(selectedStageIdx !== null ? selectedStageIdx : activeStageIdx) + 1} dari {stages.length}</div>
                                </div>
                                <span className={`badge ${isSequential && !allPrevDone && activeStage.status === 'active' ? 'badge-warning' : getStatusBadge(activeStage.status)}`}>
                                    {isSequential && !allPrevDone && activeStage.status === 'active'
                                        ? '🔒 Terkunci'
                                        : (STATUS_LABELS[activeStage.status] || 'Draft')}
                                </span>
                            </div>

                            {/* PJ Info */}
                            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '1rem', fontSize: '0.8125rem' }}>
                                <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 600 }}>PENANGGUNG JAWAB & KOLABORATOR</div>
                                        {(isAdmin || isProjectCreator || isFlexibleCategory || activeStage?.pjId === currentUser?.id) && activeStage?.status !== 'done' && activeStage?.status !== 'archived' && (
                                            <button
                                                type="button"
                                                onClick={() => openAssignModal(selectedStageIdx !== null ? selectedStageIdx : activeStageIdx)}
                                                style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.7rem', fontWeight: 600, padding: 0 }}
                                                title="Tambah atau kelola kolaborator tahapan"
                                            >
                                                ✎ Kelola
                                            </button>
                                        )}
                                    </div>
                                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.375rem', marginTop: '0.125rem' }}>
                                        {pj ? (
                                            <>
                                                <div style={{ display: 'flex' }}>
                                                    <div className="user-avatar" style={{ width: '24px', height: '24px', fontSize: '0.6rem', border: '2px solid var(--surface)' }} title={`PJ Utama: ${pj.name}`}>{pj.avatar}</div>
                                                    {coPjList.map((cp, cIdx) => (
                                                        <div key={cp.id || cIdx} className="user-avatar" style={{ width: '24px', height: '24px', fontSize: '0.6rem', marginLeft: '-8px', border: '2px solid var(--surface)' }} title={`Kolaborator ${cIdx + 1}: ${cp.name}`}>{cp.avatar}</div>
                                                    ))}
                                                </div>
                                                <span>
                                                    {pj.name}
                                                    {coPjList.length > 0 && ` (Kolaborasi: ${coPjList.map(c => c.name).join(', ')})`}
                                                </span>
                                            </>
                                        ) : '—'}
                                    </div>
                                </div>
                                <div>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 600 }}>DEADLINE</div>
                                    <div style={{
                                        fontWeight: 600, marginTop: '0.125rem',
                                        color: isOverdue(activeStage) ? 'var(--danger)' : 'var(--text)'
                                    }}>
                                        {formatDate(activeStage.deadline)}
                                        {activeStage.deadline && (() => {
                                            const cd = getDeadlineCountdown(activeStage.deadline)
                                            if (!cd) return null
                                            return <span style={{ fontSize: '0.7rem', marginLeft: '0.375rem', color: cd.overdue ? 'var(--danger)' : 'var(--text-muted)' }}>
                                                ({cd.text})
                                            </span>
                                        })()}
                                    </div>
                                </div>
                            </div>

                            {/* Deskripsi Pekerjaan */}
                            {(activeStage.description || isFlexibleCategory) && (
                                <div style={{ marginBottom: '1.25rem', padding: '0.85rem 1rem', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                                        <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.025em' }}>
                                            DESKRIPSI PEKERJAAN
                                        </span>
                                        {(isAdmin || isProjectCreator || isMyStage) && !isEditingDescription && activeStage.status !== 'archived' && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setIsEditingDescription(true)
                                                    setEditingDescriptionValue(activeStage.description || '')
                                                }}
                                                style={{ background: 'none', border: 'none', color: 'var(--primary)', cursor: 'pointer', fontSize: '0.7rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.2rem', padding: 0 }}
                                            >
                                                ✎ {activeStage.description ? 'Ubah Deskripsi' : 'Tambah Deskripsi'}
                                            </button>
                                        )}
                                    </div>
                                    {isEditingDescription ? (
                                        <div style={{ marginTop: '0.5rem' }}>
                                            <textarea
                                                rows={3}
                                                value={editingDescriptionValue}
                                                onChange={e => setEditingDescriptionValue(e.target.value)}
                                                placeholder="Tuliskan rincian atau instruksi tugas untuk tahapan ini..."
                                                style={{ width: '100%', fontSize: '0.8rem', padding: '0.5rem', borderRadius: '6px', border: '1px solid var(--primary)', outline: 'none', resize: 'vertical', background: '#fff' }}
                                                autoFocus
                                            />
                                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem', marginTop: '0.35rem' }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem' }}
                                                    onClick={() => setIsEditingDescription(false)}
                                                >
                                                    Batal
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-sm"
                                                    style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem' }}
                                                    onClick={async () => {
                                                        await updateStage(activeStage.id, { description: editingDescriptionValue.trim() || null })
                                                        setIsEditingDescription(false)
                                                        showToast('Deskripsi tahapan berhasil diperbarui!', 'success')
                                                    }}
                                                >
                                                    Simpan
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div style={{ fontSize: '0.8125rem', color: activeStage.description ? 'var(--text)' : 'var(--text-muted)', fontStyle: activeStage.description ? 'normal' : 'italic', whiteSpace: 'pre-wrap', lineHeight: '1.45' }}>
                                            {activeStage.description || 'Belum ada deskripsi pekerjaan untuk tahapan ini.'}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* --- TAHAP KHUSUS PROYEK TERBITAN: OUTPUT & ASSET PUBLIKASI --- */}
                            {/* Tahap 5: Penginputan Nomor Induk Penerbitan */}
                            {isStageNip && (
                                <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8fafc', borderRadius: '0.75rem', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            🔢 Nomor Induk Penerbitan (NIP) & Tahun Terbit
                                        </div>
                                        {activeStage.metadata?.nip && (
                                            <span className="badge badge-done" style={{ fontSize: '0.7rem' }}>✓ Data Tersimpan</span>
                                        )}
                                    </div>
                                    
                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.85rem', lineHeight: '1.4' }}>
                                        Gunakan <strong>Generator NIP Terintegrasi</strong> di bawah untuk membuat NIP otomatis (judul &amp; wilayah diambil dari proyek/profil penulis) atau masukkan manual. Data ini akan otomatis diteruskan ke Dasbor Katalog SiPena pada Tahap Unggah.
                                    </p>

                                    <InlineNipGenerator
                                        project={project}
                                        existingNip={nipInput || activeStage.metadata?.nip || ''}
                                        disabled={!canEditStageAsset}
                                        onGenerated={async ({ nip, publishYear, barcode }) => {
                                            setNipInput(nip)
                                            setPublishYearInput(String(publishYear))
                                            await handleSaveMetadata({
                                                nip,
                                                publishYear: Number(publishYear) || new Date().getFullYear(),
                                                ...(barcode ? { nipBarcode: barcode } : {}),
                                            }, 'NIP berhasil digenerate & otomatis tersimpan ke tahapan!')
                                        }}
                                    />

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.85rem' }}>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.35rem' }}>
                                                Nomor Induk Penerbitan (NIP) <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={nipInput}
                                                onChange={e => setNipInput(e.target.value)}
                                                placeholder="Contoh: NIP-2026-0042..."
                                                disabled={!canEditStageAsset}
                                                style={{
                                                    width: '100%',
                                                    padding: '0.5rem 0.75rem',
                                                    fontSize: '0.85rem',
                                                    borderRadius: '0.5rem',
                                                    border: '1px solid #cbd5e1',
                                                    background: !canEditStageAsset ? '#f1f5f9' : '#fff'
                                                }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.35rem' }}>
                                                Tahun Terbit <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            <input
                                                type="number"
                                                value={publishYearInput}
                                                onChange={e => setPublishYearInput(e.target.value)}
                                                placeholder="2026"
                                                min="2000"
                                                max="2100"
                                                disabled={!canEditStageAsset}
                                                style={{
                                                    width: '100%',
                                                    padding: '0.5rem 0.75rem',
                                                    fontSize: '0.85rem',
                                                    borderRadius: '0.5rem',
                                                    border: '1px solid #cbd5e1',
                                                    background: !canEditStageAsset ? '#f1f5f9' : '#fff'
                                                }}
                                            />
                                        </div>
                                    </div>

                                    {canEditStageAsset ? (
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                onClick={() => {
                                                    if (!nipInput.trim()) {
                                                        showToast('Nomor Induk Penerbitan (NIP) wajib diisi', 'error')
                                                        return
                                                    }
                                                    handleSaveMetadata({
                                                        nip: nipInput.trim(),
                                                        publishYear: Number(publishYearInput) || new Date().getFullYear()
                                                    }, 'NIP dan Tahun Terbit berhasil disimpan!')
                                                }}
                                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem' }}
                                            >
                                                💾 Simpan NIP & Tahun
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                            🔒 {!isMyStage ? 'Hanya Penanggung Jawab (PJ) tahapan ini yang dapat mengisi dan menyimpan Nomor Induk Penerbitan.' : activeStage.status === 'done' ? 'Tahapan telah selesai (seluruh aset telah terkunci).' : 'Tahapan belum aktif atau terkunci untuk pengisian.'}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Tahap 6: Desain Sampul */}
                            {isStageSampul && (
                                <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8fafc', borderRadius: '0.75rem', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            🎨 Berkas Desain Sampul Asli (PNG)
                                        </div>
                                        {activeStage.metadata?.coverUrl && (
                                            <span className="badge badge-done" style={{ fontSize: '0.7rem' }}>✓ Sampul Siap</span>
                                        )}
                                    </div>

                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.85rem', lineHeight: '1.4' }}>
                                        Unggah file sampul depan asli berformat <strong>PNG (.png)</strong> dengan ukuran <strong>maksimal 2 MB</strong>. Berkas ini akan langsung menjadi cover buku di katalog publik SiPena.
                                    </p>

                                    {activeStage.metadata?.coverUrl ? (
                                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', padding: '0.75rem', background: '#fff', borderRadius: '0.5rem', border: '1px solid #e2e8f0', marginBottom: '0.75rem' }}>
                                            <img
                                                src={activeStage.metadata.coverUrl}
                                                alt="Cover Sampul Depan"
                                                style={{ width: '80px', height: '110px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1', boxShadow: '0 2px 4px rgba(0,0,0,0.06)' }}
                                            />
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0f172a', wordBreak: 'break-all' }}>
                                                    {activeStage.metadata.coverFileName || 'cover_depan_asli.png'}
                                                </div>
                                                <div style={{ fontSize: '0.75rem', color: '#16a34a', marginTop: '0.25rem' }}>
                                                    ✓ Berkas tersimpan di server
                                                </div>
                                                <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                                    <a
                                                        href={activeStage.metadata.coverUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="btn btn-ghost btn-sm"
                                                        style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                                    >
                                                        👁️ Lihat Penuh ↗
                                                    </a>
                                                    {canEditStageAsset && (
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            disabled={isUploadingAsset}
                                                            onClick={() => coverFileRef.current?.click()}
                                                            style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                                        >
                                                            {isUploadingAsset ? 'Mengunggah...' : '🔄 Ganti File'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div style={{ padding: '1rem', textAlign: 'center', background: '#fff', borderRadius: '0.5rem', border: '2px dashed #cbd5e1', marginBottom: '0.75rem' }}>
                                            <div style={{ fontSize: '1.5rem', marginBottom: '0.35rem' }}>🖼️</div>
                                            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                                                Belum ada berkas sampul PNG
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                                                Khusus file PNG asli (maksimal 2 MB)
                                            </div>
                                            {canEditStageAsset ? (
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-sm"
                                                    disabled={isUploadingAsset}
                                                    onClick={() => coverFileRef.current?.click()}
                                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem' }}
                                                >
                                                    {isUploadingAsset ? 'Mengunggah...' : '📤 Unggah Sampul Depan'}
                                                </button>
                                            ) : (
                                                <div style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                                                    🔒 {!isMyStage ? 'Hanya Penanggung Jawab (PJ) Desain Sampul yang dapat mengunggah berkas ini.' : activeStage.status === 'done' ? 'Tahapan telah selesai (seluruh aset telah terkunci).' : 'Tahapan belum aktif atau terkunci untuk pengunggahan.'}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <input
                                        type="file"
                                        ref={coverFileRef}
                                        onChange={handleCoverUpload}
                                        accept="image/png,image/jpeg,image/webp"
                                        style={{ display: 'none' }}
                                    />
                                </div>
                            )}

                            {/* Tahap 9: Penerbitan ISBN */}
                            {isStageIsbn && (
                                <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8fafc', borderRadius: '0.75rem', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            🔖 Nomor ISBN (Cetak & Digital)
                                        </div>
                                        {(activeStage.metadata?.isbnCetak || activeStage.metadata?.isbnDigital) && (
                                            <span className="badge badge-done" style={{ fontSize: '0.7rem' }}>✓ ISBN Tersimpan</span>
                                        )}
                                    </div>

                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.85rem', lineHeight: '1.4' }}>
                                        Inputkan nomor ISBN yang diterbitkan oleh Perpusnas. <em>Isi kedua kolom dengan tanda '-' jika buku tidak memerlukan ISBN (poin tahap otomatis 0).</em>
                                    </p>

                                    {(isbnCetakInput.trim() === '-' && isbnDigitalInput.trim() === '-') && (
                                        <div style={{
                                            background: '#fffbeb',
                                            border: '1px solid #fcd34d',
                                            color: '#92400e',
                                            borderRadius: '0.5rem',
                                            padding: '0.5rem 0.75rem',
                                            fontSize: '0.75rem',
                                            fontWeight: 600,
                                            marginBottom: '0.85rem',
                                        }}>
                                            ℹ️ Kedua kolom ISBN diisi "-" (tanpa ISBN) — poin tahap Penerbitan ISBN otomatis menjadi <strong>0 Poin</strong>.
                                        </div>
                                    )}

                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.85rem' }}>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.35rem' }}>
                                                ISBN Cetak <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={isbnCetakInput}
                                                onChange={e => setIsbnCetakInput(e.target.value)}
                                                placeholder="Contoh: 978-623-000-000-0 atau -"
                                                disabled={!canEditStageAsset}
                                                style={{
                                                    width: '100%',
                                                    padding: '0.5rem 0.75rem',
                                                    fontSize: '0.85rem',
                                                    borderRadius: '0.5rem',
                                                    border: '1px solid #cbd5e1',
                                                    background: !canEditStageAsset ? '#f1f5f9' : '#fff'
                                                }}
                                            />
                                        </div>
                                        <div>
                                            <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 600, color: 'var(--text)', marginBottom: '0.35rem' }}>
                                                ISBN Digital (PDF / EPUB) <span style={{ color: 'var(--danger)' }}>*</span>
                                            </label>
                                            <input
                                                type="text"
                                                value={isbnDigitalInput}
                                                onChange={e => setIsbnDigitalInput(e.target.value)}
                                                placeholder="Contoh: 978-623-000-000-1 atau -"
                                                disabled={!canEditStageAsset}
                                                style={{
                                                    width: '100%',
                                                    padding: '0.5rem 0.75rem',
                                                    fontSize: '0.85rem',
                                                    borderRadius: '0.5rem',
                                                    border: '1px solid #cbd5e1',
                                                    background: !canEditStageAsset ? '#f1f5f9' : '#fff'
                                                }}
                                            />
                                        </div>
                                    </div>

                                    {canEditStageAsset ? (
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                onClick={() => {
                                                    const cetakVal = isbnCetakInput.trim() || '-'
                                                    const digitalVal = isbnDigitalInput.trim() || '-'
                                                    if (!isbnCetakInput.trim() && !isbnDigitalInput.trim()) {
                                                        showToast('Mohon isi minimal salah satu kolom ISBN atau tanda "-"', 'error')
                                                        return
                                                    }
                                                    const isNoIsbn = cetakVal === '-' && digitalVal === '-'
                                                    handleSaveMetadata({
                                                        isbnCetak: cetakVal,
                                                        isbnDigital: digitalVal
                                                    }, isNoIsbn ? 'Data tanpa ISBN (-) disimpan — poin tahap otomatis menjadi 0 Poin.' : 'Data ISBN berhasil disimpan!')
                                                }}
                                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem' }}
                                            >
                                                💾 Simpan Data ISBN
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                            🔒 {!isMyStage ? 'Hanya Penanggung Jawab (PJ) tahapan ini yang dapat mengisi dan menyimpan nomor ISBN.' : activeStage.status === 'done' ? 'Tahapan telah selesai (seluruh aset telah terkunci).' : 'Tahapan belum aktif atau terkunci untuk pengisian.'}
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Tahap 10: Pembuatan Dummy Final */}
                            {isStageDummyFinal && (
                                <div style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8fafc', borderRadius: '0.75rem', border: '1px solid #e2e8f0' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            📑 Berkas Dummy Final (PDF)
                                        </div>
                                        {activeStage.metadata?.dummyPdfUrl && (
                                            <span className="badge badge-done" style={{ fontSize: '0.7rem' }}>✓ PDF Siap</span>
                                        )}
                                    </div>

                                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.85rem', lineHeight: '1.4' }}>
                                        Unggah file naskah dummy final berformat <strong>PDF (.pdf)</strong> dengan ukuran <strong>maksimal 10 MB</strong>. Berkas ini akan diteruskan untuk publikasi dan baca daring di SiPena.
                                    </p>

                                    {activeStage.metadata?.dummyPdfUrl ? (
                                        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', padding: '0.75rem', background: '#fff', borderRadius: '0.5rem', border: '1px solid #e2e8f0', marginBottom: '0.75rem' }}>
                                            <div style={{ width: '48px', height: '48px', borderRadius: '8px', background: '#fee2e2', color: '#dc2626', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', flexShrink: 0 }}>
                                                📕
                                            </div>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#0f172a', wordBreak: 'break-all' }}>
                                                    {activeStage.metadata.dummyPdfFileName || 'dummy_final_buku.pdf'}
                                                </div>
                                                <div style={{ fontSize: '0.75rem', color: '#16a34a', marginTop: '0.2rem' }}>
                                                    ✓ Berkas PDF tersimpan di server
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
                                                <a
                                                    href={activeStage.metadata.dummyPdfUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                                >
                                                    📥 Unduh / Buka ↗
                                                </a>
                                                {canEditStageAsset && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-secondary btn-sm"
                                                        disabled={isUploadingAsset}
                                                        onClick={() => dummyPdfFileRef.current?.click()}
                                                        style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                                                    >
                                                        {isUploadingAsset ? 'Mengunggah...' : '🔄 Ganti PDF'}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    ) : (
                                        <div style={{ padding: '1rem', textAlign: 'center', background: '#fff', borderRadius: '0.5rem', border: '2px dashed #cbd5e1', marginBottom: '0.75rem' }}>
                                            <div style={{ fontSize: '1.5rem', marginBottom: '0.35rem' }}>📄</div>
                                            <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.25rem' }}>
                                                Belum ada berkas dummy final PDF
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                                                Format PDF dokumen resmi (maksimal 10 MB)
                                            </div>
                                            {canEditStageAsset ? (
                                                <button
                                                    type="button"
                                                    className="btn btn-primary btn-sm"
                                                    disabled={isUploadingAsset}
                                                    onClick={() => dummyPdfFileRef.current?.click()}
                                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem' }}
                                                >
                                                    {isUploadingAsset ? 'Mengunggah...' : '📤 Unggah Berkas Dummy Final (.PDF)'}
                                                </button>
                                            ) : (
                                                <div style={{ fontSize: '0.75rem', color: '#64748b', fontStyle: 'italic', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
                                                    🔒 {!isMyStage ? 'Hanya Penanggung Jawab (PJ) Pembuatan Dummy Final yang dapat mengunggah berkas ini.' : activeStage.status === 'done' ? 'Tahapan telah selesai (seluruh aset telah terkunci).' : 'Tahapan belum aktif atau terkunci untuk pengunggahan.'}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    <input
                                        type="file"
                                        ref={dummyPdfFileRef}
                                        onChange={handleDummyPdfUpload}
                                        accept=".pdf,application/pdf"
                                        style={{ display: 'none' }}
                                    />
                                </div>
                            )}

                            {/* Tahap 11: Unggah ke SiPena dan Ipusnas */}
                            {isStageUploadSipena && (
                                <div style={{ marginBottom: '1.25rem', padding: '1.25rem', background: '#eff6ff', borderRadius: '0.75rem', border: '1px solid #bfdbfe' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                                        <h4 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e3a8a', display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
                                            🚀 Integrasi SiPena (Zero Double Work)
                                        </h4>
                                        <span className="badge" style={{ background: '#dbeafe', color: '#1d4ed8', border: '1px solid #93c5fd', fontSize: '0.7rem' }}>
                                            Siap Kirim ke Katalog
                                        </span>
                                    </div>

                                    <p style={{ fontSize: '0.78rem', color: '#1e40af', marginBottom: '1rem', lineHeight: '1.45' }}>
                                        Naskah telah siap diunggah. Seluruh data hasil tahapan proyek di bawah ini telah dikumpulkan secara otomatis. Klik tombol <strong>Input ke SiPena</strong> untuk langsung membuka formulir katalog SiPena dengan data yang telah terisi lengkap. Anda cukup melengkapi sinopsis dan kategori!
                                    </p>

                                    {/* Ringkasan Data Proyek yang siap dimasukkan */}
                                    <div style={{ background: '#fff', borderRadius: '0.5rem', border: '1px solid #dbeafe', padding: '0.85rem', marginBottom: '1rem' }}>
                                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                            📋 Ringkasan Data yang Akan Diteruskan:
                                        </div>
                                        
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.6rem', fontSize: '0.78rem' }}>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Judul Buku:</span>{' '}
                                                <strong style={{ color: '#0f172a' }}>{project.title || '—'}</strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Penulis:</span>{' '}
                                                <strong style={{ color: '#0f172a' }}>{project.author || '—'}</strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Nomor Induk (NIP):</span>{' '}
                                                <strong style={{ color: aggregatedNip ? '#0f172a' : '#ef4444' }}>
                                                    {aggregatedNip || 'Belum diisi di Tahap 5'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Tahun Terbit:</span>{' '}
                                                <strong style={{ color: '#0f172a' }}>{aggregatedYear}</strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>ISBN Cetak:</span>{' '}
                                                <strong style={{ color: aggregatedIsbnCetak ? '#0f172a' : '#ef4444' }}>
                                                    {aggregatedIsbnCetak || 'Belum diisi di Tahap 9'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>ISBN Digital:</span>{' '}
                                                <strong style={{ color: aggregatedIsbnDigital ? '#0f172a' : '#ef4444' }}>
                                                    {aggregatedIsbnDigital || 'Belum diisi di Tahap 9'}
                                                </strong>
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Berkas Sampul Depan:</span>{' '}
                                                {aggregatedCover ? (
                                                    <span style={{ color: '#16a34a', fontWeight: 600 }}>✓ Tersedia (.PNG)</span>
                                                ) : (
                                                    <span style={{ color: '#ef4444', fontWeight: 500 }}>Belum diunggah di Tahap 6</span>
                                                )}
                                            </div>
                                            <div>
                                                <span style={{ color: '#64748b' }}>Berkas Dummy Final:</span>{' '}
                                                {aggregatedDummyPdf ? (
                                                    <span style={{ color: '#16a34a', fontWeight: 600 }}>✓ Tersedia (.PDF)</span>
                                                ) : (
                                                    <span style={{ color: '#ef4444', fontWeight: 500 }}>Belum diunggah di Tahap 10</span>
                                                )}
                                            </div>
                                            <div style={{ gridColumn: '1 / -1', borderTop: '1px dashed #e2e8f0', paddingTop: '0.4rem', color: '#64748b' }}>
                                                <span>Tim Produksi:</span>{' '}
                                                <span style={{ color: '#334155' }}>
                                                    Editor: <strong>{editorName || '—'}</strong> | Penata Letak: <strong>{layoutName || '—'}</strong> | Desain Sampul: <strong>{coverDesignerName || '—'}</strong>
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                                        <Link
                                            to={`/admin/katalog?action=add&judul=${encodeURIComponent(project.title || '')}&penulis=${encodeURIComponent(project.author || '')}&tahun=${encodeURIComponent(aggregatedYear || '')}&nip=${encodeURIComponent(aggregatedNip || '')}&isbn=${encodeURIComponent(aggregatedIsbnCetak || '')}&isbnDigital=${encodeURIComponent(aggregatedIsbnDigital || '')}&sampul=${encodeURIComponent(aggregatedCover || '')}&pdf=${encodeURIComponent(aggregatedDummyPdf || '')}&editor=${encodeURIComponent(editorName || '')}&penataLetak=${encodeURIComponent(layoutName || '')}&desainSampul=${encodeURIComponent(coverDesignerName || '')}&projectId=${encodeURIComponent(project.id || '')}&fromProject=1`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="btn btn-primary btn-sm"
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: '#2563eb', border: 'none', padding: '0.5rem 1rem', fontSize: '0.825rem', fontWeight: 600 }}
                                        >
                                            📥 Input ke SiPena ↗
                                        </Link>
                                        <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                                            (Membuka tab baru Form Input Katalog SiPena)
                                        </span>
                                    </div>
                                </div>
                            )}

                            {/* Progress */}
                            {activeStage.status !== 'done' && activeStage.status !== 'archived' && (
                                <div style={{ marginBottom: '1rem' }}>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 600, marginBottom: '0.375rem' }}>PROGRES</div>
                                    {(isAdmin && !isMyStage) || !isStageEditable ? (
                                        /* Admin: read-only progress display */
                                        <div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                                <div style={{ flex: 1, height: '8px', background: 'var(--surface-hover)', borderRadius: '4px', overflow: 'hidden' }}>
                                                    <div style={{ width: `${activeStage.progress || 0}%`, height: '100%', background: 'var(--primary)', borderRadius: '4px', transition: 'width 0.3s' }} />
                                                </div>
                                                <span style={{ fontSize: '0.8rem', fontWeight: 600, minWidth: '40px' }}>{activeStage.progress || 0}%</span>
                                            </div>
                                            {activeStage.status === 'review' && (
                                                <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'var(--warning)', fontWeight: 600 }}>
                                                    🔒 Menunggu review admin
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        /* PJ: interactive progress buttons */
                                        <>
                                            <div className="progress-steps">
                                                {[0, 25, 50, 75, 100].map(val => {
                                                    const isProposalLocked = activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted'
                                                    const displayProgress = isProposalLocked 
                                                        ? 100 
                                                        : (localProgress !== null ? localProgress : activeStage.progress)
                                                    const isLocked = activeStage.status === 'review' || activeStage.status === 'done' || activeStage.status === 'archived' || isProposalLocked
                                                    return (
                                                        <button
                                                            key={val}
                                                            className={`progress-step ${displayProgress >= val ? 'filled' : ''} ${displayProgress === val ? 'current' : ''}`}
                                                            onClick={() => handleProgress(val)}
                                                            disabled={!isMyStage || isLocked}
                                                        >
                                                            {val}%
                                                        </button>
                                                    )
                                                })}
                                            </div>
                                            {/* Save Progress Button — only when changed AND not at 100% */}
                                            {localProgress !== null && localProgress !== activeStage.progress && localProgress !== 100 && (
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    style={{ marginTop: '0.5rem' }}
                                                    onClick={handleSaveProgress}
                                                    disabled={activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted' || activeStage.status === 'review'}
                                                >
                                                    Simpan Progress
                                                </button>
                                            )}
                                            {/* Tombol Aksi Tata Letak Prelim Saja (Khusus Terbitan -> Tata Letak Naskah) */}
                                            {isTataLetakTerbitan && activeStage.status !== 'done' && isMyStage && (
                                                <div style={{ marginTop: '0.85rem', marginBottom: '0.75rem' }}>
                                                    <button
                                                        type="button"
                                                        onClick={async () => {
                                                            if (activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted' || activeStage.status === 'review') {
                                                                showToast('Status terkunci — usulan sedang dalam proses review', 'warning')
                                                                return
                                                            }
                                                            const isCurrentPrelim = activeStage.score === 5;
                                                            const nextScore = isCurrentPrelim ? 0 : 5;
                                                            try {
                                                                await updateStage(activeStage.id, { 
                                                                    isPrelimOnly: !isCurrentPrelim,
                                                                    score: nextScore
                                                                })
                                                                showToast(!isCurrentPrelim ? 'Status diubah ke Tata Letak Prelim Saja (5 Poin)' : 'Status dikembalikan ke Tata Letak Standar', 'info')
                                                            } catch (e) {
                                                                console.error(e)
                                                                showToast('Gagal mengubah status prelim', 'error')
                                                            }
                                                        }}
                                                        disabled={activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted' || activeStage.status === 'review'}
                                                        className={`w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2.5 border-2 cursor-pointer shadow-sm active:scale-[0.98] ${
                                                            activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted' || activeStage.status === 'review'
                                                                ? 'opacity-60 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200'
                                                                : activeStage.score === 5 
                                                                    ? 'bg-blue-600 text-white border-blue-600 ring-2 ring-blue-500/30' 
                                                                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100 hover:border-slate-400'
                                                        }`}
                                                    >
                                                        <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-black border ${
                                                            activeStage.score === 5 ? 'bg-white text-blue-600 border-white' : 'bg-white text-transparent border-slate-400'
                                                        }`}>
                                                            ✓
                                                        </span>
                                                        <span>
                                                            Tata Letak Prelim Saja{' '}
                                                            <span className={`font-normal text-[11px] ${activeStage.score === 5 ? 'text-blue-100' : 'text-slate-500'}`}>
                                                                (Klik jika pengerjaan hanya prelim — poin yang diperoleh 5 Poin)
                                                            </span>
                                                        </span>
                                                    </button>
                                                </div>
                                            )}
                                            {/* Panel Jumlah Halaman & Aturan Skor Terkunci (Penyuntingan, Tata Letak, Terjemahan) */}
                                            {isPerPageStage && activeStage.status !== 'done' && activeStage.status !== 'archived' && isMyStage && (
                                                <div className="mt-4 mb-3 rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-2xs">
                                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                                        <div className="flex items-center gap-2">
                                                            <span className="material-symbols-outlined text-[18px] text-[#1c51a1]">calculate</span>
                                                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                                                Halaman Dikerjakan & Aturan Skor
                                                            </span>
                                                        </div>
                                                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#1c51a1] border border-blue-100">
                                                            {isPrelimOnlyMode
                                                                ? 'Mode Prelim: 5 Poin'
                                                                : `Perolehan: ${savedStagePageCount > 0 ? Math.round((savedStagePageCount / (stagePageMultiplier || 10)) * stagePerPageScore * 100) / 100 : 0} Poin`}
                                                        </span>
                                                    </div>

                                                    {/* Input Jumlah Halaman */}
                                                    {!isPrelimOnlyMode && (
                                                        <div className="bg-slate-50/80 border border-slate-200/80 rounded-lg p-3">
                                                            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                                                                Jumlah Halaman yang Dikerjakan *
                                                            </label>
                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    value={stagePageCountInput}
                                                                    onChange={e => setStagePageCountInput(e.target.value)}
                                                                    disabled={activeStage.proposalStatus === 'pending' || activeStage.status === 'review'}
                                                                    placeholder="Contoh: 120"
                                                                    className="w-40 bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1c51a1]"
                                                                />
                                                                <span className="text-xs text-slate-500">halaman</span>
                                                                {String(stagePageCountInput || '') !== String(activeStage.pageCount ?? '') && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={handleSaveStagePageCount}
                                                                        disabled={isSavingPageCount || activeStage.proposalStatus === 'pending'}
                                                                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1c51a1] text-white hover:bg-[#163d7a] disabled:opacity-50 transition-colors"
                                                                    >
                                                                        {isSavingPageCount ? 'Menyimpan...' : 'Simpan Halaman'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                            <p className="text-[10px] text-slate-500 mt-1.5">
                                                                Wajib diisi dan disimpan sebelum menyelesaikan tahapan ini.
                                                            </p>
                                                        </div>
                                                    )}

                                                    {/* Aturan Skor Per Halaman (Terkunci Secara Default) */}
                                                    <div className="bg-slate-50/80 border border-slate-200/80 rounded-lg p-3 space-y-2.5">
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                                                                <span className="material-symbols-outlined text-[15px] text-slate-500">
                                                                    {isScoreRuleUnlocked ? 'lock_open' : 'lock'}
                                                                </span>
                                                                Aturan Skor Per Halaman
                                                            </span>
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                                isScoreRuleUnlocked
                                                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                                                    : 'bg-slate-200/80 text-slate-700'
                                                            }`}>
                                                                {isScoreRuleUnlocked ? 'Terbuka (Silakan Ubah)' : 'Terkunci'}
                                                            </span>
                                                        </div>

                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="text-[11px] text-slate-500">Skor</span>
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isScoreRuleUnlocked && ruleScoreInput !== null ? ruleScoreInput : stagePerPageScore}
                                                                    onChange={e => setRuleScoreInput(e.target.value)}
                                                                    disabled={!isScoreRuleUnlocked || activeStage.proposalStatus === 'pending'}
                                                                    className={`w-20 rounded-lg px-2.5 py-1.5 text-xs font-bold border ${
                                                                        isScoreRuleUnlocked
                                                                            ? 'bg-white border-[#1c51a1] text-slate-900'
                                                                            : 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                                                                    }`}
                                                                />
                                                            </div>
                                                            <span className="text-xs font-semibold text-slate-500">poin per</span>
                                                            <div className="flex items-center gap-1.5">
                                                                <input
                                                                    type="number"
                                                                    min="1"
                                                                    value={isScoreRuleUnlocked && ruleMultiplierInput !== null ? ruleMultiplierInput : stagePageMultiplier}
                                                                    onChange={e => setRuleMultiplierInput(e.target.value)}
                                                                    disabled={!isScoreRuleUnlocked || activeStage.proposalStatus === 'pending'}
                                                                    className={`w-20 rounded-lg px-2.5 py-1.5 text-xs font-bold border ${
                                                                        isScoreRuleUnlocked
                                                                            ? 'bg-white border-[#1c51a1] text-slate-900'
                                                                            : 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                                                                    }`}
                                                                />
                                                                <span className="text-[11px] text-slate-500">halaman</span>
                                                            </div>

                                                            {!isScoreRuleUnlocked ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setUnlockRuleReason('');
                                                                        setShowUnlockRuleModal(true);
                                                                    }}
                                                                    disabled={activeStage.proposalStatus === 'pending'}
                                                                    className="ml-auto px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-slate-300 text-slate-700 hover:border-[#1c51a1] hover:text-[#1c51a1] transition-colors inline-flex items-center gap-1"
                                                                >
                                                                    <span className="material-symbols-outlined text-[14px]">lock_open</span>
                                                                    Ubah Aturan
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={handleSaveScoreRule}
                                                                    disabled={isSavingScoreRule}
                                                                    className="ml-auto px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[#1c51a1] text-white hover:bg-[#163d7a] transition-colors inline-flex items-center gap-1"
                                                                >
                                                                    <span className="material-symbols-outlined text-[14px]">lock</span>
                                                                    {isSavingScoreRule ? 'Menyimpan...' : 'Simpan & Kunci'}
                                                                </button>
                                                            )}
                                                        </div>

                                                        {activeStage.scoreRuleUnlockReason && (
                                                            <div className="text-[10px] text-slate-500 italic">
                                                                Alasan perubahan terakhir: "{activeStage.scoreRuleUnlockReason}"
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Checklist Poin Krusial (Khusus Terbitan & Medsos atau tahapan yang punya checklist) */}
                                            {activeChecklist.length > 0 && (
                                                <div className="mt-4 mb-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                                                    <div className="flex items-center justify-between gap-2 mb-2.5">
                                                        <div className="flex items-center gap-2">
                                                            <span className="material-symbols-outlined text-[18px] text-[#1c51a1]">fact_check</span>
                                                            <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                                                                Checklist Poin Krusial
                                                            </span>
                                                        </div>
                                                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                            isChecklistComplete
                                                                ? 'bg-emerald-100 text-emerald-700'
                                                                : 'bg-amber-100 text-amber-800'
                                                        }`}>
                                                            {checkedChecklistCount} / {activeChecklist.length} Dicek
                                                        </span>
                                                    </div>
                                                    <div className="space-y-2">
                                                        {activeChecklist.map((chk, cIdx) => {
                                                            const isChkLocked = activeStage.status === 'done' || activeStage.status === 'archived' || activeStage.proposalStatus === 'pending' || !isMyStage;
                                                            return (
                                                                <label
                                                                    key={chk.id || cIdx}
                                                                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-all ${
                                                                        chk.checked
                                                                            ? 'bg-emerald-50/60 border-emerald-200'
                                                                            : 'bg-white border-slate-200 hover:border-[#1c51a1]/50'
                                                                    } ${isChkLocked ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={!!chk.checked}
                                                                        disabled={isChkLocked || isSavingChecklist}
                                                                        onChange={() => {
                                                                            if (isChkLocked || isSavingChecklist) return;
                                                                            if (!chk.checked) {
                                                                                setChecklistConfirmItem(chk);
                                                                            } else {
                                                                                handleUncheckChecklistItem(chk);
                                                                            }
                                                                        }}
                                                                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1c51a1] focus:ring-[#1c51a1] cursor-pointer"
                                                                    />
                                                                    <div className="flex-1 min-w-0">
                                                                        <div className={`text-xs leading-relaxed ${chk.checked ? 'text-slate-700 font-medium' : 'text-slate-800'}`}>
                                                                            {chk.text}
                                                                        </div>
                                                                        {chk.checked && chk.checkedByName && (
                                                                            <div className="text-[10px] text-emerald-700 mt-0.5">
                                                                                Dicek oleh {chk.checkedByName}{chk.checkedAt ? ` · ${formatDateTime(chk.checkedAt)}` : ''}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Gatekeeper Warning & Revisi Lintas-Tahap (Kendali Kualitas / Tinjauan Konten) */}
                                            {isQcOrTinjauanGatekeeper && ['active', 'revision'].includes(activeStage.status) && (isMyStage || isAdmin) && (
                                                <div className="mt-3 mb-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2.5">
                                                    <div className="flex items-start justify-between gap-3 flex-wrap">
                                                        <div className="min-w-0 flex-1">
                                                            <div className="text-xs font-bold text-[#1c51a1] flex items-center gap-1.5">
                                                                <span className="material-symbols-outlined text-[16px]">rule</span>
                                                                <span>Kontrol Kualitas & Pengembalian Revisi</span>
                                                            </div>
                                                            <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                                                                Jika ditemukan kesalahan pada tahapan sebelumnya, kembalikan ke tahapan terkait untuk diperbaiki.
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setGatekeeperTargetStageId(previousStagesForRevision[0]?.id || '');
                                                                setGatekeeperRevReason('');
                                                                setShowGatekeeperRevModal(true);
                                                            }}
                                                            disabled={previousStagesForRevision.length === 0}
                                                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40 transition-all inline-flex items-center gap-1.5 shrink-0"
                                                        >
                                                            <span className="material-symbols-outlined text-[15px]">assignment_return</span>
                                                            Kembalikan untuk Revisi
                                                        </button>
                                                    </div>
                                                    {pendingPreviousRevisions.length > 0 && (
                                                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 font-semibold">
                                                            Menunggu perbaikan revisi pada tahap:{' '}
                                                            {pendingPreviousRevisions.map(s => s.label).join(', ')}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {/* Submit Proposal / Complete Stage / Review Button */}
                                            {activeStage.status !== 'review' && activeStage.status !== 'done' && activeStage.status !== 'archived' && isMyStage && (() => {
                                                const isProgress100 = localProgress === 100 || activeStage.progress === 100 || activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted';
                                                const currentLinkVal = (resultLink !== null ? resultLink : activeStage.resultLink || '').trim();
                                                const hasUnsavedLink = resultLink !== null && resultLink !== (activeStage.resultLink || '') && resultLink !== '';
                                                const hasSavedLink = !!currentLinkVal && !hasUnsavedLink;
                                                const hasUnsavedPageCount = isPerPageStage && !isPrelimOnlyMode && String(stagePageCountInput || '') !== String(activeStage.pageCount ?? '');
                                                const hasValidPageCount = !isPerPageStage || isPrelimOnlyMode || (savedStagePageCount > 0 && !hasUnsavedPageCount);

                                                if (isTataLetakTerbitan && activeStage.proposalStatus !== 'accepted') {
                                                    const missingReasons = [];
                                                    if (!isProgress100) missingReasons.push('pilih Progres 100%');
                                                    if (!hasValidPageCount) missingReasons.push(hasUnsavedPageCount ? 'klik Simpan Halaman' : 'isi Jumlah Halaman');
                                                    if (!isChecklistComplete) missingReasons.push(`centang ${activeChecklist.length} poin checklist`);
                                                    if (!hasSavedLink) missingReasons.push(hasUnsavedLink ? 'klik Simpan Link' : 'isi Link Hasil Kerja');
                                                    const canSubmitProposal = isProgress100 && hasValidPageCount && isChecklistComplete && hasSavedLink && activeStage.proposalStatus !== 'pending';

                                                    return (
                                                        <div style={{ marginTop: '0.75rem' }}>
                                                            <button
                                                                className="btn btn-warning btn-sm"
                                                                onClick={handleAjukanUsulan}
                                                                disabled={!canSubmitProposal}
                                                            >
                                                                {activeStage.proposalStatus === 'pending' ? 'Usulan Sedang Diproses...' : 'Ajukan Usulan'}
                                                            </button>
                                                            {missingReasons.length > 0 && activeStage.proposalStatus !== 'pending' && (
                                                                <p className="text-[11px] text-amber-700 mt-1.5 font-medium">
                                                                    Syarat aktif: {missingReasons.join(', ')}.
                                                                </p>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                if (isSelfCompleteCategory) {
                                                    const missingReasons = [];
                                                    if (!isProgress100) missingReasons.push('pilih Progres 100%');
                                                    if (!hasValidPageCount) missingReasons.push(hasUnsavedPageCount ? 'klik Simpan Halaman' : 'isi Jumlah Halaman');
                                                    if (!isChecklistComplete) missingReasons.push(`centang ${activeChecklist.length} poin checklist`);
                                                    if (!hasSavedLink) missingReasons.push(hasUnsavedLink ? 'klik Simpan Link' : 'isi Link Hasil Kerja');
                                                    if (pendingPreviousRevisions.length > 0) missingReasons.push('tunggu revisi tahap sebelumnya selesai');
                                                    const canComplete = isProgress100 && hasValidPageCount && isChecklistComplete && hasSavedLink && pendingPreviousRevisions.length === 0;

                                                    return (
                                                        <div style={{ marginTop: '0.75rem' }}>
                                                            <button
                                                                className="btn btn-success btn-sm inline-flex items-center gap-1.5"
                                                                onClick={handleCompleteStage}
                                                                disabled={isCompletingStage || !canComplete}
                                                            >
                                                                <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                                                {isCompletingStage ? 'Menyelesaikan...' : 'Selesaikan Tahapan'}
                                                            </button>
                                                            {missingReasons.length > 0 && (
                                                                <p className="text-[11px] text-amber-700 mt-1.5 font-medium">
                                                                    Syarat aktif: {missingReasons.join(', ')}.
                                                                </p>
                                                            )}
                                                        </div>
                                                    );
                                                }

                                                if (isProgress100) {
                                                    return (
                                                        <button
                                                            className="btn btn-warning btn-sm"
                                                            style={{ marginTop: '0.5rem' }}
                                                            onClick={() => {
                                                                if (hasUnsavedLink) {
                                                                    showToast('Silakan klik "Simpan Progress" terlebih dahulu agar link hasil kerja tersimpan sebelum mengajukan review!', 'warning')
                                                                    return
                                                                }
                                                                setShowReviewConfirm(true)
                                                            }}
                                                        >
                                                            Ajukan Review
                                                        </button>
                                                    );
                                                }
                                                return null;
                                            })()}
                                            {(activeStage.status === 'review' || activeStage.proposalStatus === 'pending' || activeStage.proposalStatus === 'accepted') && (
                                                <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: activeStage.proposalStatus === 'accepted' ? '#15803d' : 'var(--warning)', fontWeight: 600 }}>
                                                    {activeStage.proposalStatus === 'accepted'
                                                        ? '✓ Usulan telah diterima & tahap selesai.'
                                                        : (activeStage.proposalStatus === 'pending'
                                                            ? '🔒 Progress terkunci di 100% — usulan sedang ditinjau oleh PJ Penyuntingan'
                                                            : `🔒 Progress terkunci — sedang menunggu review admin${activeStage.submittedAt ? ` (Diajukan: ${formatDateTime(activeStage.submittedAt)})` : ''}`)}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}

                            {/* Folder Pekerjaan: from nearest previous stage with resultLink or project-level GDrive */}
                            {(() => {
                                const previousStagesWithLinks = stages
                                    .filter(s => s.order < activeStage.order && s.resultLink)
                                    .sort((a, b) => b.order - a.order)
                                const folderLink = previousStagesWithLinks[0]?.resultLink || project.gdriveLink
                                return (
                                    <div style={{ marginBottom: '1rem' }}>
                                        <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 600 }}>LINK MODAL KERJA</div>
                                        {folderLink ? (
                                            <a href={folderLink} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.375rem' }}>
                                                Folder GDrive ↗
                                            </a>
                                        ) : (
                                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                                Belum tersedia
                                            </span>
                                        )}
                                    </div>
                                )
                            })()}

                            {/* Link Hasil Kerja */}
                            {activeStage.status !== 'done' && activeStage.status !== 'archived' && (
                                <div className="form-group">
                                    <label className="form-label">Link Hasil Kerja</label>
                                    {isStageEditable ? (
                                        /* PJ: editable input */
                                        <>
                                            <div className="input-with-icon">
                                                <input
                                                    type="url"
                                                    value={resultLink !== null ? resultLink : (activeStage.resultLink || '')}
                                                    onChange={e => setResultLink(e.target.value)}
                                                    placeholder="https://docs.google.com/..." autoComplete="off"
                                                />
                                                {(resultLink || activeStage.resultLink) && (
                                                    <span className={`input-icon ${(() => {
                                                        const val = resultLink !== null ? resultLink : activeStage.resultLink
                                                        try { new URL(val); return 'valid' } catch { return 'invalid' }
                                                    })()}`}>
                                                        {(() => { const val = resultLink !== null ? resultLink : activeStage.resultLink; try { new URL(val); return '✓' } catch { return '✗' } })()}
                                                    </span>
                                                )}
                                            </div>
                                            {/* Save result link button */}
                                            {resultLink !== null && resultLink !== (activeStage.resultLink || '') && resultLink !== '' && (
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    style={{ marginTop: '0.5rem' }}
                                                    onClick={handleSaveResultLink}
                                                >
                                                    💾 Simpan Link
                                                </button>
                                            )}
                                            {/* Show saved link as clickable */}
                                            {activeStage.resultLink && (resultLink === null || resultLink === '' || resultLink === activeStage.resultLink) && (
                                                <a
                                                    href={activeStage.resultLink}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--primary)' }}
                                                >
                                                    🔗 Buka Hasil Kerja ↗
                                                </a>
                                            )}
                                        </>
                                    ) : (
                                        /* Admin: read-only clickable link */
                                        activeStage.resultLink ? (
                                            <a
                                                href={activeStage.resultLink}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.8rem', color: 'var(--primary)' }}
                                            >
                                                🔗 {activeStage.resultLink} ↗
                                            </a>
                                        ) : (
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Belum ada link hasil kerja</div>
                                        )
                                    )}
                                </div>
                            )}

                            {/* Display result link for completed/archived stages (read-only) */}
                            {(activeStage.status === 'done' || activeStage.status === 'archived') && activeStage.resultLink && (
                                <div style={{ marginBottom: '1rem' }}>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', fontWeight: 600 }}>HASIL KERJA</div>
                                    <a href={activeStage.resultLink} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem' }}>
                                        {activeStage.resultLink} ↗
                                    </a>
                                </div>
                            )}

                            {/* Review Confirmation Modal */}
                            {showReviewConfirm && (
                                <div className="modal-overlay" onClick={() => setShowReviewConfirm(false)}>
                                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                                        <div className="modal-header">
                                            <div className="card-title">Konfirmasi Review</div>
                                        </div>
                                        <div style={{ padding: '1rem', fontSize: '0.85rem' }}>
                                            <p>Apakah Anda yakin mengajukan review untuk tahap <strong>"{activeStage.label}"</strong>?</p>
                                            <p style={{ color: 'var(--warning)', fontWeight: 600, fontSize: '0.8rem' }}>Progress tidak bisa diubah setelah review diajukan.</p>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '0 1rem 1rem' }}>
                                            <button className="btn btn-ghost" onClick={() => setShowReviewConfirm(false)}>Batal</button>
                                            <button className="btn btn-warning" onClick={handleSubmitReview}>Ya, Ajukan Review</button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Panel Usulan Tata Letak - Hanya untuk PJ Penyuntingan */}
                    {isTataLetakReviewer && activeStage && ['active', 'revision'].includes(activeStage.status) && activeStage.proposalStatus === 'pending' && (
                        <div className="card" style={{ borderColor: 'var(--primary)' }}>
                            <div className="card-title" style={{ marginBottom: '0.75rem' }}>Panel Usulan Tata Letak</div>
                            <p style={{ fontSize: '0.85rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>
                                Penata letak mengusulkan hasil kerja tata letak naskah dengan perolehan poin <strong>{getStageDynamicScore(project, activeStage, categoriesMap)}</strong> poin. Jika hasil sudah sesuai, selesaikan tahapan langsung.
                            </p>
                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <button className="btn btn-success" onClick={() => {
                                    setUsulanAction('accept')
                                    setUsulanConfirmed(false)
                                    setUsulanScore(getStageDynamicScore(project, activeStage, categoriesMap))
                                    setShowUsulanModal(true)
                                }}>
                                    Selesaikan Tahapan
                                </button>
                                <button className="btn btn-danger" onClick={() => { 
                                    setUsulanAction('revise')
                                    setShowUsulanModal(true) 
                                }}>
                                    Revisi Usulan
                                </button>
                            </div>
                        </div>
                    )}

                    {/* QC Panel - Admin & Reviewer Only (tidak lagi gerbang wajib untuk Terbitan & Medsos, kecuali status legacy 'review') */}
                    {canReviewStage && activeStage && (activeStage.status === 'review' || (!isSelfCompleteCategory && activeStage.status === 'done')) && (
                        <div className="card" style={{ borderColor: 'var(--primary)' }}>
                            <div className="card-title" style={{ marginBottom: '0.75rem' }}>Panel QC</div>

                            {activeStage.status === 'review' && (
                                <>
                                    <div style={{
                                        background: '#fffbeb',
                                        border: '1px solid #fde68a',
                                        borderRadius: '8px',
                                        padding: '10px 12px',
                                        marginBottom: '0.85rem',
                                        fontSize: '0.8rem',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        gap: '4px'
                                    }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#92400e' }}>
                                            <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>assignment_turned_in</span>
                                            <span>Pengajuan Review</span>
                                        </div>
                                        <div style={{ color: '#78350f', marginTop: '2px' }}>
                                            <strong>Diajukan oleh:</strong> {activeStage.pj?.name || 'PJ Terpilih'}
                                        </div>
                                        <div style={{ color: '#78350f' }}>
                                            <strong>Waktu Pengajuan:</strong> {activeStage.submittedAt ? formatDateTime(activeStage.submittedAt) : 'Menunggu Review'}
                                        </div>
                                        {activeStage.resultLink && (
                                            <div style={{ marginTop: '2px' }}>
                                                <strong>Hasil Kerja:</strong>{' '}
                                                <a href={activeStage.resultLink} target="_blank" rel="noopener noreferrer" style={{ color: '#2563eb', textDecoration: 'underline' }}>
                                                    Buka Tautan ↗
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                                        <button className="btn btn-success" onClick={() => {
                                            setQcAction('approve')
                                            setQcConfirmed(false)
                                            setQcScore(getStageDynamicScore(project, activeStage, categoriesMap))
                                            // Non-aktifkan auto-select next stage untuk kategori terbitan (hybrid workflow)
                                            if (isSequential && project.category !== 'terbitan') {
                                                const nextPendingIdx = stages.findIndex((s, idx) => idx > activeStageIdx && s.status !== 'done' && s.status !== 'archived')
                                                if (nextPendingIdx !== -1) {
                                                    setNextStageIdx(nextPendingIdx.toString())
                                                    fetchCandidates(stages[nextPendingIdx].id, setNextCandidates, setNextCandidatesLoading)
                                                } else {
                                                    setNextStageIdx('')
                                                }
                                            } else {
                                                setNextStageIdx('')
                                            }
                                            setShowQcModal(true)
                                        }}>
                                            Setuju
                                        </button>
                                        <button className="btn btn-danger" onClick={() => { setQcAction('revise'); setShowQcModal(true) }}>
                                            Revisi
                                        </button>
                                    </div>
                                </>
                            )}

                            {activeStage.status === 'done' && (
                                <div>
                                    <div style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: 600, marginBottom: '0.25rem' }}>
                                        ✅ Tahap ini telah disetujui {activeStage.approvedAt ? `(${formatDate(activeStage.approvedAt)})` : ''}
                                    </div>
                                    {activeStage.submittedAt && (
                                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginBottom: '0.5rem' }}>
                                            🕒 Tanggal perolehan poin (Diajukan): {formatDateTime(activeStage.submittedAt)}
                                        </div>
                                    )}
                                    <button
                                        className="btn btn-outline btn-sm"
                                        style={{ fontSize: '0.75rem' }}
                                        onClick={() => { setRevisionReason(''); setShowRevisionModal(true) }}
                                    >
                                        🔄 Ajukan Revisi
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Admin Override Panel — untuk memulihkan tahapan stuck di status active (akibat bug atau kesalahan alur) */}
                    {isAdmin && activeStage && activeStage.status === 'active' && (() => {
                        // Cek apakah semua tahap sebelumnya sudah done/archived
                        const prevIdx = stages.findIndex(s => s.id === activeStage.id)
                        const prevAllDone = prevIdx <= 0 || stages.slice(0, prevIdx).every(s => s.status === 'done' || s.status === 'archived')
                        if (!prevAllDone) return null
                        return (
                            <div className="card" style={{ borderColor: '#f59e0b', background: 'rgba(245,158,11,0.05)' }}>
                                <div className="card-title" style={{ marginBottom: '0.5rem', color: '#b45309', fontSize: '0.85rem' }}>
                                    ⚠ Admin: Pemulihan Tahapan
                                </div>
                                <p style={{ fontSize: '0.75rem', color: '#92400e', marginBottom: '0.75rem' }}>
                                    Tahapan ini sedang berjalan namun semua tahap sebelumnya sudah selesai. Jika tahapan ini terkena bug status (sebelumnya sudah selesai lalu kembali aktif), admin dapat langsung menandainya sebagai selesai.
                                </p>
                                <button
                                    className="btn btn-sm"
                                    style={{ background: '#b45309', color: '#fff', border: 'none', fontSize: '0.75rem' }}
                                    onClick={async () => {
                                        const ok = await showConfirm({
                                            title: 'Paksa Tandai Selesai',
                                            message: `Paksa tandai tahap "${activeStage.label}" sebagai SELESAI? Lakukan ini hanya jika tahap ini terkena bug status.`,
                                            type: 'warning',
                                            confirmText: 'Paksa Selesai'
                                        })
                                        if (!ok) return
                                        try {
                                            await updateStage(activeStage.id, { status: 'done', progress: 100 })
                                            showToast(`Tahap "${activeStage.label}" berhasil ditandai selesai.`, 'success')
                                        } catch (e) {
                                            showToast('Gagal memperbarui status tahap.', 'error')
                                        }
                                    }}
                                >
                                    ✅ Paksa Tandai Selesai
                                </button>
                            </div>
                        )
                    })()}

                    {/* PJ Revision Card — visible to PJ when their stage is done */}
                    {!isAdmin && isMyStage && activeStage && activeStage.status === 'done' && (
                        <div className="card" style={{ borderColor: 'var(--success)', background: 'var(--success-bg, #f0fdf4)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                                <span style={{ fontSize: '1.1rem' }}>✅</span>
                                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--success)' }}>Tahapan Anda sudah disetujui</div>
                            </div>
                            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                                Jika masih ada yang perlu diperbaiki, Anda dapat mengajukan revisi.
                            </p>
                            {activeStage.revisionReason && (
                                <div style={{ fontSize: '0.75rem', color: '#b45309', background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 'var(--radius)', padding: '0.5rem 0.75rem', marginBottom: '0.75rem' }}>
                                    <strong>⚠ Catatan revisi sebelumnya:</strong> {activeStage.revisionReason}
                                </div>
                            )}
                            <button
                                className="btn btn-outline btn-sm"
                                onClick={() => { setRevisionReason(''); setShowRevisionModal(true) }}
                            >
                                🔄 Ajukan Revisi
                            </button>
                        </div>
                    )}

                    {/* Notes / Discussion */}
                    <div className="card" ref={discussionRef}>
                        <div className="card-title" style={{ marginBottom: '0.75rem' }}>💬 Catatan & Diskusi</div>

                        <div className="chat-messages">
                            {(!activeStage?.notes || activeStage.notes.length === 0) ? (
                                <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem', padding: '1rem' }}>
                                    Belum ada catatan
                                </div>
                            ) : (
                                activeStage.notes.map((note, idx) => (
                                    <div key={idx} className={`chat-bubble ${note.from === currentUser.name ? 'sent' : 'received'}`}>
                                        <div className="chat-sender">{note.from}</div>
                                        <div className="chat-text-content" style={{ fontSize: '0.85rem', lineHeight: '1.4' }}>
                                            {renderFormattedText(note.text)}
                                        </div>
                                        {note.attachment && (
                                            <div style={{ marginTop: '0.5rem' }}>
                                                <a href={note.attachment} target="_blank" rel="noopener noreferrer">
                                                    <img src={note.attachment} alt="Attachment" style={{ maxWidth: '100%', maxHeight: '200px', borderRadius: '4px' }} />
                                                </a>
                                            </div>
                                        )}
                                        <div className="chat-time">
                                            {new Date(note.time).toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="chat-input" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <input
                                type="file"
                                id="noteFile"
                                style={{ display: 'none' }}
                                accept="image/*"
                                onChange={handleAttachmentChange}
                            />
                            <label
                                htmlFor="noteFile"
                                style={{
                                    cursor: 'pointer', padding: '0.5rem', borderRadius: '4px',
                                    background: noteAttachment ? 'var(--primary)' : 'var(--surface-hover)',
                                    color: noteAttachment ? '#fff' : 'inherit',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}
                                title={noteAttachment ? noteAttachment.name : "Lampirkan Gambar"}
                            >
                                📎
                            </label>
                            <textarea
                                value={noteText}
                                onChange={e => setNoteText(e.target.value)}
                                onPaste={handlePasteImage}
                                placeholder="Tulis catatan..."
                                onKeyDown={e => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault()
                                        handleSendNote()
                                    }
                                }}
                                style={{
                                    flex: 1,
                                    resize: 'vertical',
                                    minHeight: '38px',
                                    maxHeight: '120px',
                                    padding: '0.55rem 0.75rem',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border-color, #e2e8f0)',
                                    fontSize: '0.85rem',
                                    fontFamily: 'inherit',
                                    lineHeight: '1.4',
                                }}
                                rows={1}
                            />
                            <button className="btn btn-primary btn-sm" onClick={handleSendNote} disabled={isUploadingNote || (!noteText.trim() && !noteAttachment)}>
                                {isUploadingNote ? 'Mengirim...' : 'Kirim'}
                            </button>
                        </div>
                        {noteAttachment && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                                File terlampir: {noteAttachment.name} <span style={{ cursor: 'pointer', color: 'var(--danger)' }} onClick={() => setNoteAttachment(null)}>✕</span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* Edit Project Modal */}
            {showEditProjectModal && (
                <div className="modal-overlay" onClick={() => setShowEditProjectModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '500px' }}>
                        <div className="modal-header">
                            <h2>✏️ Edit Proyek</h2>
                            <button className="modal-close" onClick={() => setShowEditProjectModal(false)}>✕</button>
                        </div>
                        <div className="modal-body">
                            <div className="form-group">
                                <label className="form-label">Judul Proyek *</label>
                                <input
                                    type="text"
                                    value={editProjectFields.title || ''}
                                    onChange={e => setEditProjectFields(f => ({ ...f, title: e.target.value }))}
                                    placeholder="Judul proyek..."
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Nama Penulis / Kontributor</label>
                                <input
                                    type="text"
                                    value={editProjectFields.author || ''}
                                    onChange={e => setEditProjectFields(f => ({ ...f, author: e.target.value }))}
                                    placeholder="Contoh: Dr. Budi Santoso, M.Hum."
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Jenis / Tipe</label>
                                {CATEGORIES[project.category]?.types?.length > 0 ? (
                                    <select
                                        value={editProjectFields.type || ''}
                                        onChange={e => setEditProjectFields(f => ({ ...f, type: e.target.value }))}
                                    >
                                        <option value="">Pilih Jenis...</option>
                                        {CATEGORIES[project.category].types.map(t => (
                                            <option key={t.id} value={t.id}>{t.label}</option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        value={editProjectFields.type || ''}
                                        onChange={e => setEditProjectFields(f => ({ ...f, type: e.target.value }))}
                                        placeholder="Jenis proyek..."
                                    />
                                )}
                            </div>
                            {isTerbitan && (
                                <div className="form-group">
                                    <label className="form-label">Jumlah Halaman Buku (Naskah)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={editProjectFields.pageCount || 0}
                                        onChange={e => setEditProjectFields(f => ({ ...f, pageCount: parseInt(e.target.value) || 0 }))}
                                        placeholder="Contoh: 150"
                                    />
                                    <div className="form-hint" style={{ marginTop: '0.25rem', fontSize: '0.75rem' }}>Digunakan untuk menentukan raihan skor secara otomatis.</div>
                                </div>
                            )}
                            <div className="form-group">
                                <label className="form-label">Deskripsi</label>
                                <textarea
                                    rows={3}
                                    value={editProjectFields.description || ''}
                                    onChange={e => setEditProjectFields(f => ({ ...f, description: e.target.value }))}
                                    placeholder="Deskripsi singkat proyek..."
                                    style={{ width: '100%' }}
                                />
                            </div>
                            <div className="form-group">
                                <label className="form-label">Link Google Drive</label>
                                <input
                                    type="url"
                                    value={editProjectFields.gdriveLink || ''}
                                    onChange={e => setEditProjectFields(f => ({ ...f, gdriveLink: e.target.value }))}
                                    placeholder="https://drive.google.com/..."
                                />
                            </div>

                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowEditProjectModal(false)}>Batal</button>
                            <button
                                className="btn btn-primary"
                                disabled={!editProjectFields.title?.trim()}
                                onClick={async () => {
                                    await updateProject(project.id, editProjectFields)
                                    setShowEditProjectModal(false)
                                    showToast('Proyek berhasil diperbarui!', 'success')
                                }}
                            >Simpan Perubahan</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Revision Request Modal */}
            {showRevisionModal && activeStage && (
                <div className="modal-overlay" onClick={() => !isSubmittingRevision && setShowRevisionModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '440px' }}>
                        <div className="modal-header">
                            <h2>🔄 Ajukan Revisi</h2>
                            <button className="modal-close" onClick={() => setShowRevisionModal(false)} disabled={isSubmittingRevision}>✕</button>
                        </div>
                        <div className="modal-body">
                            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                Tahap yang akan direvisi: <strong>"{activeStage.label}"</strong>
                            </p>
                            <div className="form-group">
                                <label className="form-label">Alasan Revisi <span style={{ color: 'var(--danger)' }}>*</span></label>
                                <textarea
                                    rows={4}
                                    value={revisionReason}
                                    onChange={e => setRevisionReason(e.target.value)}
                                    placeholder="Jelaskan dengan jelas apa yang perlu direvisi..."
                                    style={{ width: '100%', resize: 'vertical' }}
                                    disabled={isSubmittingRevision}
                                />
                                <div style={{ fontSize: '0.72rem', color: revisionReason.trim().length < 5 ? 'var(--danger)' : 'var(--text-muted)', marginTop: '0.25rem' }}>
                                    {revisionReason.trim().length}/5 karakter minimum
                                </div>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowRevisionModal(false)} disabled={isSubmittingRevision}>Batal</button>
                            <button
                                className="btn btn-warning"
                                disabled={revisionReason.trim().length < 5 || isSubmittingRevision}
                                onClick={async () => {
                                    setIsSubmittingRevision(true)
                                    try {
                                        const updated = await api.stages.requestRevision(activeStage.id, revisionReason.trim())
                                        await updateStage(activeStage.id, { status: 'active', revisionReason: revisionReason.trim() })
                                        setShowRevisionModal(false)
                                        setRevisionReason('')
                                        showToast('Revisi berhasil diajukan. Tahapan dibuka kembali.', 'success')
                                    } catch (e) {
                                        showToast(e.message || 'Gagal mengajukan revisi', 'error')
                                    } finally {
                                        setIsSubmittingRevision(false)
                                    }
                                }}
                            >
                                {isSubmittingRevision ? 'Memproses...' : '🔄 Kirim Permintaan Revisi'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Usulan Modal */}
            {showUsulanModal && (
                <div className="modal-overlay" onClick={() => setShowUsulanModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{usulanAction === 'accept' ? 'Selesaikan Tahapan Tata Letak' : 'Revisi Usulan'}</h2>
                            <button className="modal-close" onClick={() => setShowUsulanModal(false)}>✕</button>
                        </div>
                        <div className="modal-body">
                            {usulanAction === 'accept' ? (
                                <>
                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
                                        Hasil kerja tata letak akan disetujui dan tahapan <strong>Tata Letak Naskah</strong> langsung <strong>diselesaikan</strong>.
                                        <div style={{ marginTop: '0.75rem', background: 'var(--surface-hover)', padding: '0.75rem', borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
                                            <div style={{ marginBottom: '0.25rem' }}>
                                                <label className="form-label" style={{ marginBottom: '0.25rem' }}>Revisi Poin Tahapan</label>
                                                <input
                                                    type="number"
                                                    className="form-control"
                                                    style={{ maxWidth: '200px', opacity: usulanConfirmed ? 0.5 : 1 }}
                                                    value={usulanScore}
                                                    onChange={e => setUsulanScore(Number(e.target.value))}
                                                    min="0"
                                                    disabled={usulanConfirmed}
                                                />
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                {usulanConfirmed ? '🔒 Skor dikunci. Uncheck konfirmasi untuk merubah.' : 'Anda berhak merubah besaran skor/poin sebelum dikonfirmasi.'}
                                            </div>
                                        </div>
                                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginTop: '1rem', cursor: 'pointer', background: 'rgba(11, 134, 55, 0.05)', padding: '0.75rem', borderRadius: 'var(--radius)' }}>
                                            <input
                                                type="checkbox"
                                                checked={usulanConfirmed}
                                                onChange={e => setUsulanConfirmed(e.target.checked)}
                                                style={{ marginTop: '0.2rem' }}
                                            />
                                            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-body)' }}>Saya mengonfirmasi skor poin dan hasil tata letak sudah sesuai untuk diselesaikan.</span>
                                        </label>
                                    </div>
                                </>
                            ) : (
                                <div className="form-group">
                                    <label className="form-label">Catatan Revisi Usulan</label>
                                    <textarea
                                        className="form-control"
                                        value={usulanNote}
                                        onChange={e => setUsulanNote(e.target.value)}
                                        placeholder="Jelaskan bagian mana yang perlu diperbaiki..."
                                        rows="4"
                                    />
                                </div>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowUsulanModal(false)}>Batal</button>
                            <button 
                                className={`btn ${usulanAction === 'accept' ? 'btn-success' : 'btn-danger'}`} 
                                onClick={handleUsulanSubmit}
                                disabled={usulanAction === 'accept' && !usulanConfirmed}
                            >
                                {usulanAction === 'accept' ? 'Selesaikan Tahapan' : 'Kirim Revisi'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* QC Modal */}
            {showQcModal && (
                <div className="modal-overlay" onClick={() => setShowQcModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{qcAction === 'approve' ? '✅ Setuju & Lanjut' : '🔄 Permintaan Revisi'}</h2>
                            <button className="modal-close" onClick={() => setShowQcModal(false)}>✕</button>
                        </div>
                        <div className="modal-body">
                            {qcAction === 'approve' && (
                                <>
                                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
                                        Tahapan <strong>"{activeStage.label}"</strong> akan ditandai selesai.
                                        <div style={{ marginTop: '0.5rem', background: 'var(--surface-hover)', padding: '0.75rem', borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
                                            <div style={{ marginBottom: '0.25rem' }}>
                                                <label className="form-label" style={{ marginBottom: '0.25rem' }}>Revisi Poin Tahapan</label>
                                                <input type="number" step="any" className="form-control" style={{ maxWidth: '200px', opacity: qcConfirmed ? 0.5 : 1 }} value={qcScore} onChange={e => setQcScore(e.target.value)} min="0" disabled={qcConfirmed} />
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{qcConfirmed ? '🔒 Skor dikunci. Uncheck konfirmasi untuk merubah.' : 'Anda berhak merubah besaran skor/poin untuk tahap ini sebelum dikonfirmasi.'}</div>
                                        </div>
                                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', marginTop: '1rem', cursor: 'pointer', background: 'rgba(28, 81, 161, 0.05)', padding: '0.75rem', borderRadius: 'var(--radius)' }}>
                                            <input type="checkbox" checked={qcConfirmed} onChange={(e) => setQcConfirmed(e.target.checked)} style={{ marginTop: '0.2rem' }} />
                                            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-body)' }}>Saya mengonfirmasi bahwa skor poin dan tautan hasil kerja sudah sesuai, tidak ada perubahan lagi.</span>
                                        </label>
                                    </div>

                                    {nextStageIdx !== '' && stages[parseInt(nextStageIdx)] ? (
                                        <div style={{ background: 'var(--surface-hover)', padding: '1rem', borderRadius: 'var(--radius)', border: '1px dashed var(--border)', marginBottom: '1.25rem' }}>
                                            <p style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-body)', marginBottom: '0.5rem' }}>
                                                Apakah ingin mengganti PJ dan deadline untuk tahap berikutnya: <strong>"{stages[parseInt(nextStageIdx)].label}"</strong>?
                                            </p>
                                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                                                Jika tidak, biarkan kosong untuk menggunakan PJ dan deadline yang sudah ditentukan sebelumnya.
                                            </p>

                                            <div className="form-group" style={{ marginBottom: '1rem' }}>
                                                <label className="form-label">PJ Tahap Berikutnya (Opsional)</label>
                                                {nextCandidatesLoading ? (
                                                    <div style={{ padding: '0.5rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Memuat kandidat...</div>
                                                ) : (
                                                    <select value={nextPjId} onChange={e => handleNextPjSelect(e.target.value)}>
                                                        <option value="">Gunakan PJ saat ini ({stages[parseInt(nextStageIdx)].pj?.name || 'Belum ditugaskan'})</option>
                                                        {nextCandidates.map(c => {
                                                            const wl = getWorkloadLevel(c.activeStages)
                                                            return (
                                                                <option key={c.id} value={c.id}>
                                                                    {c.name}{wl ? ` ⚠ (${wl.label})` : ''}
                                                                </option>
                                                            )
                                                        })}
                                                    </select>
                                                )}
                                            </div>

                                            {nextSelectedWorkload && (() => {
                                                const wl = getWorkloadLevel(nextSelectedWorkload.activeStages)
                                                if (!wl) return null
                                                return (
                                                    <div style={{ padding: '0.5rem 0.75rem', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 'var(--radius)', fontSize: '0.78rem', color: '#b45309', marginTop: '-0.5rem', marginBottom: '1rem' }}>
                                                        <strong>⚠ Peringatan Beban Kerja:</strong> <strong>{nextSelectedWorkload.name}</strong> sedang menangani <strong>{wl.count} tahapan aktif lain ({wl.label})</strong>.
                                                    </div>
                                                )
                                            })()}

                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label className="form-label">Deadline Baru (Opsional)</label>
                                                <input type="date" value={nextDeadline} onChange={e => setNextDeadline(e.target.value)} />
                                                {stages[parseInt(nextStageIdx)].deadline && (
                                                    <div className="form-hint" style={{ marginTop: '0.25rem' }}>
                                                        Deadline saat ini: {formatDate(stages[parseInt(nextStageIdx)].deadline)}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ) : (
                                        (stages.filter(s => s.id !== activeStage.id && s.status !== 'done' && s.status !== 'archived').length === 0) ? (
                                            <div style={{ padding: '1rem', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 'var(--radius)', fontSize: '0.82rem', color: '#065f46' }}>
                                                🎉 Ini adalah tahapan terakhir! Proyek akan selesai sepenuhnya setelah tahapan ini disetujui.
                                            </div>
                                        ) : null
                                    )}
                                </>
                            )}
                            {qcAction === 'revise' && (
                                <div className="form-group">
                                    <label className="form-label">Catatan Revisi *</label>
                                    <textarea
                                        rows={4}
                                        value={revisionNote}
                                        onChange={e => setRevisionNote(e.target.value)}
                                        placeholder="Jelaskan apa yang harus direvisi..."
                                        required
                                        style={{ width: '100%' }}
                                    />
                                </div>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowQcModal(false)} disabled={isApprovingQc}>Batal</button>
                            {qcAction === 'approve' ? (
                                <button className="btn btn-success" onClick={handleApprove} disabled={isApprovingQc || !qcConfirmed}>
                                    {isApprovingQc ? 'Memproses...' : 'Setujui'}
                                </button>
                            ) : (
                                <button className="btn btn-danger" onClick={handleRevise} disabled={isApprovingQc}>
                                    {isApprovingQc ? 'Memproses...' : 'Kirim Revisi'}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Assign Stage Modal */}
            {showAssignModal && (() => {
                const canEditMainPj = isAdmin || currentUser?.id === project.createdBy || isFlexibleCategory;
                return (
                <div className="modal-overlay" onClick={() => setShowAssignModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Assign PJ & Deadline</h2>
                            <button className="modal-close" onClick={() => setShowAssignModal(false)}>✕</button>
                        </div>
                        <div className="modal-body">
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                Tahap: <strong>{stages[assignStageIdx]?.label}</strong>
                            </p>
                            <div className="form-group">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                                    <label className="form-label" style={{ margin: 0 }}>Penanggung Jawab Utama</label>
                                    {currentUser?.id && canEditMainPj && assignPjId !== currentUser.id && (
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            style={{ fontSize: '0.7rem', color: 'var(--primary)', padding: '0 0.25rem' }}
                                            onClick={() => handleAssignPjSelect(currentUser.id)}
                                        >
                                            + Pilih Saya Sebagai PJ
                                        </button>
                                    )}
                                </div>
                                {candidatesLoading ? (
                                    <div style={{ padding: '0.5rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Memuat kandidat berdasarkan skill...</div>
                                ) : candidates.length === 0 ? (
                                    <div style={{ padding: '0.5rem', color: 'var(--danger)', fontSize: '0.8rem' }}>Tidak ada kandidat dengan skill yang sesuai.</div>
                                ) : (
                                    <select value={assignPjId} onChange={e => handleAssignPjSelect(e.target.value)} disabled={!canEditMainPj}>
                                        <option value="">Pilih PJ ({candidates.length} kandidat)</option>
                                        {candidates.map(c => {
                                                const wl = getWorkloadLevel(c.activeStages)
                                                return (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name}{wl ? ` ⚠ (${wl.label})` : ''}
                                                    </option>
                                                )
                                            })}
                                    </select>
                                )}
                            </div>
                            {selectedWorkload && (() => {
                                const wl = getWorkloadLevel(selectedWorkload.activeStages)
                                if (!wl) return null
                                return (
                                    <div style={{ padding: '0.5rem 0.75rem', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 'var(--radius)', fontSize: '0.78rem', color: '#b45309', marginBottom: '0.75rem' }}>
                                        <strong>⚠ Peringatan Beban Kerja:</strong> <strong>{selectedWorkload.name}</strong> sedang menangani <strong>{wl.count} tahapan aktif lain ({wl.label})</strong>.
                                        <div style={{ marginTop: '0.35rem', fontStyle: 'italic', fontSize: '0.72rem' }}>Anda tetap bisa meng-assign (override). Klik "Simpan" untuk melanjutkan.</div>
                                    </div>
                                )
                            })()}
                            {/* Multi-Select Kolaborator / Rekan Kerja (Bebas Berapapun Jumlahnya) */}
                            <div className="form-group" style={{ marginTop: '0.75rem', marginBottom: '1rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                                    <label className="form-label" style={{ margin: 0, fontWeight: 700 }}>
                                        Kolaborator / Rekan Kerja
                                    </label>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                        {assignCoPjIds.length > 0 ? `${assignCoPjIds.length} Kolaborator Terpilih` : 'Opsional'}
                                    </span>
                                </div>
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                                    Poin tahapan akan otomatis dibagi rata untuk PJ Utama dan seluruh Kolaborator ({1 + assignCoPjIds.length} personil).
                                </div>

                                {/* List badge kolaborator yang sudah dipilih */}
                                {assignCoPjIds.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.6rem' }}>
                                        {assignCoPjIds.map((coId, idx) => {
                                            const candidate = candidates.find(c => c.id === coId)
                                            const stageObj = stages[assignStageIdx]
                                            const stageCoPj = stageObj?.coPjs?.find(c => c.id === coId) || activeStage?.coPjs?.find(c => c.id === coId)
                                            const coName = candidate?.name || stageCoPj?.name || (activeStage?.coPj?.id === coId ? activeStage.coPj.name : 'Kolaborator ' + (idx + 1))
                                            return (
                                                <span
                                                    key={coId}
                                                    style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.35rem',
                                                        padding: '0.25rem 0.6rem',
                                                        borderRadius: '20px',
                                                        background: '#eff6ff',
                                                        color: '#1d4ed8',
                                                        fontSize: '0.78rem',
                                                        fontWeight: 600,
                                                        border: '1px solid #bfdbfe'
                                                    }}
                                                >
                                                    <span className="material-symbols-outlined text-[14px]">group</span>
                                                    {coName}
                                                    <button
                                                        type="button"
                                                        onClick={() => setAssignCoPjIds(prev => prev.filter(id => id !== coId))}
                                                        style={{
                                                            background: 'transparent',
                                                            border: 'none',
                                                            color: '#1d4ed8',
                                                            cursor: 'pointer',
                                                            padding: '0 2px',
                                                            fontSize: '0.85rem',
                                                            display: 'flex',
                                                            alignItems: 'center'
                                                        }}
                                                        title="Hapus Kolaborator"
                                                    >
                                                        ✕
                                                    </button>
                                                </span>
                                            )
                                        })}
                                    </div>
                                )}

                                {/* Dropdown penambahan kolaborator (tanpa batasan jumlah) */}
                                {candidates.filter(c => c.id !== assignPjId && !assignCoPjIds.includes(c.id)).length > 0 ? (
                                    candidatesLoading ? (
                                        <div style={{ padding: '0.5rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>Memuat kandidat...</div>
                                    ) : (
                                        <select
                                            value=""
                                            onChange={e => {
                                                const val = e.target.value
                                                if (val && !assignCoPjIds.includes(val) && val !== assignPjId) {
                                                    setAssignCoPjIds(prev => [...prev, val])
                                                }
                                            }}
                                        >
                                            <option value="">+ Tambah Kolaborator ({candidates.filter(c => c.id !== assignPjId && !assignCoPjIds.includes(c.id)).length} kandidat)...</option>
                                            {candidates
                                                .filter(c => c.id !== assignPjId && !assignCoPjIds.includes(c.id))
                                                .map(c => {
                                                    const wl = getWorkloadLevel(c.activeStages)
                                                    return (
                                                        <option key={c.id} value={c.id}>
                                                            {c.name}{wl ? ` ⚠ (${wl.label})` : ''}
                                                        </option>
                                                    )
                                                })}
                                        </select>
                                    )
                                ) : (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '0.25rem 0' }}>
                                        Semua personil yang tersedia telah dipilih.
                                    </div>
                                )}
                            </div>
                            <div className="form-group">
                                <label className="form-label">Deadline</label>
                                <input type="date" value={assignDeadline} onChange={e => setAssignDeadline(e.target.value)} disabled={!canEditMainPj} />
                            </div>
                            {isAdmin && !['terbitan', 'medsos', 'keuangan'].includes(project.category) && (
                                <div className="form-group">
                                    <label className="form-label">Skor / Poin Tahapan</label>
                                    <input
                                        type="number"
                                        step="any"
                                        min="0"
                                        value={assignScore}
                                        onChange={e => setAssignScore(e.target.value)}
                                        placeholder="0"
                                    />
                                </div>
                            )}
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowAssignModal(false)}>Batal</button>
                            <button className="btn btn-primary" onClick={handleAssignStage} disabled={!assignPjId}>
                                {selectedWorkload ? '⚠ Override & Simpan' : 'Simpan'}
                            </button>
                        </div>
                    </div>
                </div>
                );
            })()}

            {/* Archive Confirm Modal */}
            {showArchiveConfirm && (
                <div className="modal-overlay" onClick={() => setShowArchiveConfirm(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>📦 Arsipkan Tahap</h2>
                            <button className="modal-close" onClick={() => setShowArchiveConfirm(false)}>✕</button>
                        </div>
                        <div className="modal-body" style={{ textAlign: 'center' }}>
                            <p>Apakah Anda yakin ingin mengarsipkan tahap <strong>"{stages[archiveStageIdx]?.label}"</strong>?</p>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>Tahap yang diarsipkan akan masuk ke halaman Arsip.</p>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowArchiveConfirm(false)}>Tidak</button>
                            <button className="btn btn-success" onClick={handleArchive}>Ya, Arsipkan</button>
                        </div>
                    </div>
                </div>
            )}
            {/* Duplicate Project Modal */}
            {showDuplicateModal && (
                <div className="modal-overlay" onClick={() => !isDuplicating && setShowDuplicateModal(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>⎘ Salin Proyek</h2>
                            <button className="modal-close" onClick={() => setShowDuplicateModal(false)} disabled={isDuplicating}>✕</button>
                        </div>
                        <div className="modal-body">
                            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                                Proyek baru akan dibuat dengan tahapan yang sama beserta penugasan PJ dan tanggal deadline.
                                Progress, catatan, dan link hasil tidak akan disalin (dimulai dari 0%).
                            </p>
                            <div className="form-group">
                                <label className="form-label">Nama Proyek Baru</label>
                                <input
                                    type="text"
                                    value={duplicateTitle}
                                    onChange={e => setDuplicateTitle(e.target.value)}
                                    placeholder="Nama proyek salinan..."
                                    autoFocus
                                    onKeyDown={e => e.key === 'Enter' && handleDuplicateProject()}
                                />
                            </div>
                            <div style={{ marginTop: '0.75rem', padding: '0.75rem', background: 'var(--primary-subtle)', borderRadius: 'var(--radius)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                <strong>Yang akan disalin:</strong>
                                <ul style={{ marginTop: '0.375rem', paddingLeft: '1.25rem' }}>
                                    <li>✅ Nama, kategori, dan jenis proyek</li>
                                    <li>✅ {stages.length} tahapan beserta penugasan PJ & tanggal deadline</li>
                                    <li>❌ Progress (0%), catatan diskusi, dan link hasil</li>
                                </ul>
                            </div>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowDuplicateModal(false)} disabled={isDuplicating}>
                                Batal
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={handleDuplicateProject}
                                disabled={isDuplicating || duplicateTitle.trim().length < 3}
                                style={{ background: 'linear-gradient(135deg,#1c51a1,#2563c0)' }}
                            >
                                {isDuplicating ? 'Menyalin...' : '⎘ Salin Sekarang'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Delete Project Confirm Modal */}
            {showDeleteConfirm && (
                <div className="modal-overlay" onClick={() => !isDeleting && setShowDeleteConfirm(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>🗑️ Hapus Proyek</h2>
                            <button className="modal-close" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}>✕</button>
                        </div>
                        <div className="modal-body" style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>⚠️</div>
                            <p style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem' }}>
                                Hapus proyek <strong>"{project.title}"</strong>?
                            </p>
                            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.25rem' }}>
                                ID: <code style={{ fontFamily: 'monospace' }}>{project.id}</code>
                            </p>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.75rem', padding: '0.5rem', background: 'var(--bg-slate-50)', borderRadius: 'var(--radius)', border: '1px solid var(--border-color)' }}>
                                ℹ️ Proyek akan dipindahkan ke <strong>Tempat Sampah</strong> dan dapat dipulihkan dalam 30 hari sebelum dihapus permanen.
                            </p>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}>
                                Batal
                            </button>
                            <button className="btn btn-danger" onClick={handleDeleteProject} disabled={isDeleting}>
                                {isDeleting ? 'Memindahkan...' : '🗑️ Pindahkan ke Sampah'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Archive Project Confirm Modal */}
            {showArchiveProjectConfirm && (
                <div className="modal-overlay" onClick={() => setShowArchiveProjectConfirm(false)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: '440px' }}>
                        <div className="modal-header">
                            <h2>📦 Arsipkan Proyek</h2>
                            <button className="modal-close" onClick={() => setShowArchiveProjectConfirm(false)}>✕</button>
                        </div>
                        <div className="modal-body" style={{ textAlign: 'center' }}>
                            <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>📦</div>
                            <p style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '0.5rem' }}>
                                Arsipkan proyek <strong>"{project.title}"</strong>?
                            </p>
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
                                Proyek ini akan muncul di menu Arsip. Proyek juga masih akan terlihat di Dashboard dan Daftar Proyek selama 2 bulan.
                            </p>
                        </div>
                        <div className="modal-footer">
                            <button className="btn btn-outline" onClick={() => setShowArchiveProjectConfirm(false)}>Tidak</button>
                            <button className="btn btn-success" onClick={handleArchiveProject}>Ya, Arsipkan</button>
                        </div>
                    </div>
                </div>
            )}

            {cropModal.isOpen && (
                <ImageCropModal
                    isOpen={cropModal.isOpen}
                    imageSrc={cropModal.imageSrc}
                    title={cropModal.title}
                    aspectRatio={cropModal.aspectRatio}
                    fileName={cropModal.fileName}
                    onConfirm={handleCropCoverConfirm}
                    onCancel={() => setCropModal(prev => ({ ...prev, isOpen: false, imageSrc: null }))}
                />
            )}

            {/* Modern Clean Checklist Confirmation Modal */}
            {checklistConfirmItem && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
                    onClick={() => !isSavingChecklist && setChecklistConfirmItem(null)}
                >
                    <div
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200/90 overflow-hidden animate-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="p-6">
                            <div className="flex items-start gap-3.5">
                                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1c51a1] flex items-center justify-center shrink-0 border border-blue-100">
                                    <span className="material-symbols-outlined text-[22px]">verified_user</span>
                                </div>
                                <div className="flex-1 min-w-0">
                                    <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                                        Konfirmasi Pengecekan Poin
                                    </h3>
                                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                        Apakah Anda yakin sudah mengecek poin ini dengan teliti?
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-semibold text-slate-800 leading-relaxed">
                                {checklistConfirmItem.text}
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setChecklistConfirmItem(null)}
                                disabled={isSavingChecklist}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                            >
                                Belum, Periksa Lagi
                            </button>
                            <button
                                type="button"
                                onClick={handleConfirmChecklistItem}
                                disabled={isSavingChecklist}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#1c51a1] hover:bg-[#163d7a] transition-colors inline-flex items-center gap-1.5 shadow-sm"
                            >
                                <span className="material-symbols-outlined text-[15px]">check</span>
                                {isSavingChecklist ? 'Menyimpan...' : 'Ya, Sudah Dicek'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Gatekeeper Cross-Stage Revision Modal (Kendali Kualitas & Tinjauan Konten) */}
            {showGatekeeperRevModal && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
                    onClick={() => !isSendingGatekeeperRev && setShowGatekeeperRevModal(false)}
                >
                    <div
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200/90 overflow-hidden animate-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
                                    <span className="material-symbols-outlined text-[18px]">assignment_return</span>
                                </div>
                                <h3 className="text-sm font-extrabold text-slate-900">
                                    Kembalikan Hasil Kerja untuk Revisi
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => !isSendingGatekeeperRev && setShowGatekeeperRevModal(false)}
                                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
                            >
                                <span className="material-symbols-outlined text-[18px]">close</span>
                            </button>
                        </div>

                        <div className="p-6 space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Pilih Tahapan Tujuan Revisi
                                </label>
                                <select
                                    value={gatekeeperTargetStageId}
                                    onChange={e => setGatekeeperTargetStageId(e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#1c51a1]"
                                >
                                    {previousStagesForRevision.map(stg => (
                                        <option key={stg.id} value={stg.id}>
                                            Tahap {stg.order}: {stg.label} {stg.pj?.name ? `(${stg.pj.name})` : ''}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Catatan / Alasan Revisi
                                </label>
                                <textarea
                                    rows={4}
                                    value={gatekeeperRevReason}
                                    onChange={e => setGatekeeperRevReason(e.target.value)}
                                    placeholder="Jelaskan detail kesalahan atau bagian yang harus diperbaiki oleh PJ tahapan tersebut..."
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-[#1c51a1]"
                                />
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowGatekeeperRevModal(false)}
                                disabled={isSendingGatekeeperRev}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleSendGatekeeperRevision}
                                disabled={isSendingGatekeeperRev || !gatekeeperTargetStageId || gatekeeperRevReason.trim().length < 3}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                            >
                                <span className="material-symbols-outlined text-[15px]">send</span>
                                {isSendingGatekeeperRev ? 'Mengirim...' : 'Kirim Permintaan Revisi'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Buka Kunci Aturan Skor Per Halaman */}
            {showUnlockRuleModal && (
                <div
                    className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
                    onClick={() => !isUnlockingRule && setShowUnlockRuleModal(false)}
                >
                    <div
                        className="bg-white rounded-2xl w-full max-w-md shadow-2xl border border-slate-200/90 overflow-hidden animate-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200">
                                    <span className="material-symbols-outlined text-[18px]">lock_open</span>
                                </div>
                                <h3 className="text-sm font-extrabold text-slate-900">
                                    Buka Kunci Aturan Skor
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => !isUnlockingRule && setShowUnlockRuleModal(false)}
                                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg"
                            >
                                <span className="material-symbols-outlined text-[18px]">close</span>
                            </button>
                        </div>

                        <div className="p-6 space-y-3">
                            <p className="text-xs text-slate-600 leading-relaxed">
                                Jelaskan alasan perubahan aturan skor per halaman. Alasan ini akan tercatat di <strong>Catatan Proyek</strong> dan dikirim ke <strong>Chat Personal Admin & Reviewer</strong>.
                            </p>
                            <div>
                                <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                    Alasan Perubahan Aturan *
                                </label>
                                <textarea
                                    rows={4}
                                    value={unlockRuleReason}
                                    onChange={e => setUnlockRuleReason(e.target.value)}
                                    placeholder="Contoh: Naskah memiliki banyak tabel/rumus kompleks sehingga perlu penyesuaian bobot skor per 10 halaman..."
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-[#1c51a1]"
                                    autoFocus
                                />
                            </div>
                        </div>

                        <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-100 flex items-center justify-end gap-2.5">
                            <button
                                type="button"
                                onClick={() => setShowUnlockRuleModal(false)}
                                disabled={isUnlockingRule}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="button"
                                onClick={handleUnlockScoreRule}
                                disabled={isUnlockingRule || unlockRuleReason.trim().length < 3}
                                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#1c51a1] hover:bg-[#163d7a] disabled:opacity-40 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                            >
                                <span className="material-symbols-outlined text-[15px]">lock_open</span>
                                {isUnlockingRule ? 'Membuka...' : 'Simpan & Buka Kunci'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <Toast message={toast.message} type={toast.type} open={toast.open} onClose={closeToast} />
        </div>
    )
}
