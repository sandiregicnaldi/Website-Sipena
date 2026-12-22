
import { Router } from "express";
import { ProjectController } from "./controllers/projectController";
import { StageController } from "./controllers/stageController";
import { NipController } from "./controllers/nipController";
import { NotificationController } from "./controllers/notificationController";
import { AdminController } from "./controllers/adminController";
import { DocumentController } from "./controllers/documentController";
import { ProfileController } from "./controllers/profileController";
import { TelegramController } from "./controllers/telegramController";
import { UploadController } from "./controllers/uploadController";
import { LogController } from "./controllers/logController";
import { SettingsController } from "./controllers/settingsController";
import { RankingsController } from "./controllers/rankingsController";
import { ChatController } from "./controllers/chatController";
import { requireAdmin, requirePJOrAdmin, requireAuth } from "./middlewares/auth";
import { auth } from "./auth";
import { toNodeHandler } from "better-auth/node";

const router = Router();

// Auth Routes are now handled in index.ts directly

// Projects (Internal Manajemen Penerbitan — wajib staff aktif / Admin)
router.get("/projects", requirePJOrAdmin, ProjectController.getAll);
router.post("/projects", requirePJOrAdmin, ProjectController.create);
router.get("/projects/archived", requirePJOrAdmin, ProjectController.getArchived);
router.get("/projects/trash", requirePJOrAdmin, ProjectController.getTrash);
router.post("/projects/:id/duplicate", requirePJOrAdmin, ProjectController.duplicate);
router.get("/projects/:id/author-region", requirePJOrAdmin, ProjectController.getAuthorRegion);
router.get("/projects/:id", requirePJOrAdmin, ProjectController.getOne);
router.patch("/projects/:id/restore", requirePJOrAdmin, ProjectController.restore);
router.delete("/projects/:id/hard-delete", requireAdmin, ProjectController.hardDelete);
router.patch("/projects/:id", requirePJOrAdmin, ProjectController.update);
router.delete("/projects/:id", requirePJOrAdmin, ProjectController.delete);

// Stages (Internal Manajemen Penerbitan — wajib staff aktif / Admin)
router.post("/stages", requirePJOrAdmin, StageController.create);
router.post("/stages/:id/claim", requirePJOrAdmin, StageController.claim);
router.patch("/stages/:id", requirePJOrAdmin, StageController.update);
router.delete("/stages/:id", requirePJOrAdmin, StageController.delete);
router.patch("/stages/:id/notes", requirePJOrAdmin, StageController.addNote);
router.patch("/stages/:id/request-revision", requirePJOrAdmin, StageController.requestRevision);
router.post("/stages/:id/send-revision", requirePJOrAdmin, StageController.sendRevisionFromQc);
router.post("/stages/:id/unlock-score-rule", requirePJOrAdmin, StageController.unlockScoreRule);
router.patch("/stages/:id/result-link", requireAdmin, StageController.updateResultLink);
router.get("/stages/candidates-by-label", requirePJOrAdmin, StageController.getCandidatesByLabel);
router.get("/stages/:id/candidates", requirePJOrAdmin, StageController.getCandidates);
router.post("/stages/auto-assign-preview", requirePJOrAdmin, StageController.autoAssignPreview);
router.patch("/projects/:id/stages/reorder", requirePJOrAdmin, StageController.reorder);


// NIP (Internal Manajemen Penerbitan)
router.get("/nip/history", requirePJOrAdmin, NipController.getHistory);
router.post("/nip/generate", requirePJOrAdmin, NipController.generate);
router.delete("/nip/:id", requirePJOrAdmin, NipController.deleteOne);
router.post("/nip/reset", requireAdmin, NipController.reset);

// Notifications (Wajib login; data di-scope ke req.user.id)
router.get("/notifications", requireAuth, NotificationController.getForUser);
router.patch("/notifications/:id/read", requireAuth, NotificationController.markRead);
router.patch("/notifications/read-all", requireAuth, NotificationController.markAllRead);

// Admin - User Management
router.get("/admin/users", requirePJOrAdmin, AdminController.getUsers);
router.post("/admin/users", requireAdmin, AdminController.createUser);
router.patch("/admin/users/:id", requirePJOrAdmin, AdminController.updateUser);
router.post("/admin/users/:id/set-password", requireAdmin, AdminController.setPassword);
router.delete("/admin/users/:id", requireAdmin, AdminController.deleteUser);

// Admin - Logs
router.get("/admin/logs", requireAdmin, LogController.getLogs);

// Documents (Internal Manajemen Penerbitan)
router.get("/documents", requirePJOrAdmin, DocumentController.getAll);
router.post("/documents", requireAdmin, DocumentController.create);
router.get("/documents/trash/all", requirePJOrAdmin, DocumentController.getTrash); // Use /trash/all to avoid conflict with :id if needed, but /trash is fine since it's above :id if we put it above. Wait, /documents/:id doesn't exist for GET, so /documents/trash is fine.
router.patch("/documents/:id/restore", requireAdmin, DocumentController.restore);
router.delete("/documents/:id/hard-delete", requireAdmin, DocumentController.hardDelete);
router.delete("/documents/:id", requireAdmin, DocumentController.delete);

// Profile
router.get("/profile", requireAuth, ProfileController.getProfile);
router.patch("/profile", requireAuth, ProfileController.updateProfile);
router.patch("/profile/skills", requireAuth, ProfileController.updateSkills);
router.post("/profile/change-password", requireAuth, ProfileController.changePassword);

// Uploads (Internal upload wajib staff aktif / Admin; avatar boleh semua user login)
router.post("/upload", requirePJOrAdmin, UploadController.uploadSingle, UploadController.handleUpload);
router.post("/upload/cover", requirePJOrAdmin, UploadController.uploadCover, UploadController.handleUploadCover);
router.post("/upload/document", requirePJOrAdmin, UploadController.uploadDocument, UploadController.handleUploadDocument);
router.post("/upload/certificate", requirePJOrAdmin, UploadController.uploadCertificate, UploadController.handleUploadCertificate);
router.post("/upload/avatar", requireAuth, UploadController.uploadAvatar, UploadController.handleUploadAvatar);

// Telegram (Internal Manajemen Penerbitan)
router.get("/telegram/status", requirePJOrAdmin, TelegramController.getStatus);
router.get("/telegram/link-token", requirePJOrAdmin, TelegramController.getLinkToken);
router.delete("/telegram/unlink", requirePJOrAdmin, TelegramController.unlink);
router.post("/telegram/webhook", TelegramController.webhook); // Public — called by Telegram servers

// Settings (categories, dll) — DISIMPAN DI DATABASE, bukan localStorage
router.get("/settings/categories", requirePJOrAdmin, SettingsController.getCategories);
router.put("/settings/categories", requireAdmin, SettingsController.saveCategories);
router.get("/settings/stage-deadlines", requirePJOrAdmin, SettingsController.getStageDeadlines);
router.put("/settings/stage-deadlines", requireAdmin, SettingsController.saveStageDeadlines);


// Rankings — data produktivitas internal tim redaksi
router.get("/rankings/productivity", requirePJOrAdmin, RankingsController.getProductivityRankings);
router.get("/rankings/workload", requirePJOrAdmin, RankingsController.getWorkload);

import { 
    SipenaContentController, 
    SipenaBooksController, 
    SipenaManuscriptsController, 
    SipenaEventsController,
    SipenaAuthorsController,
    SipenaReportsController
} from "./controllers/sipenaController";

// Chat & Messaging (Internal Manajemen Penerbitan)
router.get("/chat/conversations", requirePJOrAdmin, ChatController.getConversations);
router.post("/chat/direct", requirePJOrAdmin, ChatController.getOrCreateDirectConversation);
router.post("/chat/groups", requirePJOrAdmin, ChatController.createGroup);
router.delete("/chat/conversations/:id", requirePJOrAdmin, ChatController.deleteConversation);
router.get("/chat/conversations/:id/messages", requirePJOrAdmin, ChatController.getMessages);
router.post("/chat/conversations/:id/messages", requirePJOrAdmin, ChatController.sendMessage);
router.delete("/chat/messages/:id", requirePJOrAdmin, ChatController.deleteMessage);
router.get("/chat/unread-summary", requirePJOrAdmin, ChatController.getUnreadSummary);
router.get("/chat/users", requirePJOrAdmin, ChatController.getUsersForChat);

// ==========================================
// SIPENA ROUTES (Website Public & Admin SiPena)
// ==========================================

// Web Content (Banner, Tentang, FAQ, Panduan)
router.get("/sipena/content/:key", SipenaContentController.getSettings); // Public access
router.put("/sipena/content/:key", requirePJOrAdmin, SipenaContentController.saveSettings); // Admin only

// Katalog Buku & Dashboard Statistik
router.get("/sipena/stats", SipenaBooksController.getStats);
router.get("/sipena/reports/overview", requirePJOrAdmin, SipenaReportsController.getComprehensiveReport);
router.get("/sipena/books", SipenaBooksController.getAll); // Public access
router.get("/sipena/books/:id", SipenaBooksController.getOne); // Public access
router.get("/sipena/books/:id/related", SipenaBooksController.getRelated); // Public access
router.post("/sipena/books/:id/rating", requireAuth, SipenaBooksController.rate); // Logged in user only
router.post("/sipena/books/:id/download", SipenaBooksController.recordDownload); // Public or logged in
router.post("/sipena/books/:id/read", SipenaBooksController.recordRead); // Public or logged in
router.post("/sipena/books", requirePJOrAdmin, SipenaBooksController.create);
router.patch("/sipena/books/:id", requirePJOrAdmin, SipenaBooksController.update);
router.delete("/sipena/books/:id", requirePJOrAdmin, SipenaBooksController.delete);

// Pengajuan Naskah
router.get("/sipena/manuscripts", requireAuth, SipenaManuscriptsController.getAll); // Admin views all or user views own
router.get("/sipena/manuscripts/:id/tracking", requireAuth, SipenaManuscriptsController.getTracking); // Live stage & notes tracking
router.post("/sipena/manuscripts", requireAuth, SipenaManuscriptsController.create); // Any logged in user (penulis/pengunjung)
router.patch("/sipena/manuscripts/:id/resubmit", requireAuth, SipenaManuscriptsController.resubmit); // Author resubmits after revision
router.patch("/sipena/manuscripts/:id/status", requirePJOrAdmin, SipenaManuscriptsController.updateStatus);

// Kegiatan (Events)
router.get("/sipena/events", SipenaEventsController.getAll); // Public access
router.get("/sipena/events/my-certificates", requireAuth, SipenaEventsController.getMyCertificates);
router.get("/sipena/events/:id", SipenaEventsController.getOne);
router.post("/sipena/events/:id/claim-certificate", requireAuth, SipenaEventsController.claimCertificate);
router.get("/sipena/events/:id/participants", requirePJOrAdmin, SipenaEventsController.getParticipants);
router.patch("/sipena/events/:id/toggle-claim", requirePJOrAdmin, SipenaEventsController.toggleClaim);
router.post("/sipena/events", requirePJOrAdmin, SipenaEventsController.create);
router.patch("/sipena/events/:id", requirePJOrAdmin, SipenaEventsController.update);
router.delete("/sipena/events/:id", requirePJOrAdmin, SipenaEventsController.delete);

// Penulis (Authors) & Klaim Karya Buku
router.get("/sipena/authors", SipenaAuthorsController.getAll); // Public access
router.get("/sipena/authors/me/book-claims", requireAuth, SipenaAuthorsController.getMyBookClaims);
router.post("/sipena/authors/me/book-claims", requireAuth, SipenaAuthorsController.claimBook);
router.delete("/sipena/authors/me/book-claims/:bookId", requireAuth, SipenaAuthorsController.removeMyBookClaim);
router.get("/sipena/authors/:id", SipenaAuthorsController.getOne); // Public access
router.post("/sipena/author-request", requireAuth, SipenaAuthorsController.submitRequest); // User submits verification
router.patch("/sipena/author-profile", requireAuth, SipenaAuthorsController.updateAuthorProfile); // Author updates profile
router.get("/sipena/admin/book-claims", requirePJOrAdmin, SipenaAuthorsController.getAdminBookClaims);
router.patch("/sipena/admin/book-claims/:id", requirePJOrAdmin, SipenaAuthorsController.reviewBookClaim);

export default router;

