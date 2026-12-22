import crypto from "crypto";
import { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { db } from "../../db";
import { appSettings, books, bookAuthors, manuscripts, events, eventParticipants, bookRatings, bookDownloads, bookReads, users, notifications, sessions, projects, stages } from "../../db/schema";
import { eq, and, sql, desc, asc, ilike, or, count, inArray, notInArray } from "drizzle-orm";
import { writeAuditLog } from "../../services/logService";
import { ProjectService } from "../../services/projectService";


// ── KONTEN WEB (Banner, Tentang, FAQ, Panduan) ──
export const SipenaContentController = {
    // Mendapatkan konten publik
    getSettings: async (req: Request, res: Response) => {
        try {
            const key = req.params.key as string;
            const setting = await db.query.appSettings.findFirst({
                where: eq(appSettings.key, key)
            });
            if (!setting) {
                return res.json({ data: null });
            }
            res.json({ data: setting.value });
        } catch (error) {
            res.status(500).json({ error: "Failed to fetch settings" });
        }
    },
    // Admin menyimpan konten
    saveSettings: async (req: Request, res: Response) => {
        try {
            const key = req.params.key as string;
            const { value } = req.body;
            
            await db.insert(appSettings)
                .values({ key, value })
                .onConflictDoUpdate({
                    target: appSettings.key,
                    set: { value, updatedAt: new Date() }
                });
                
            res.json({ success: true });
        } catch (error) {
            res.status(500).json({ error: "Failed to save settings" });
        }
    }
};


// Helper: resolve book ID whether it's a UUID or a legacy numeric identifier / index
