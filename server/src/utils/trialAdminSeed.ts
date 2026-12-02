import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { db } from "../db";
import { accounts, users } from "../db/schema";

export interface TrialAdminResult {
    email: string;
    password: string;
    name: string;
    userId: string;
    created: boolean;
}

export async function ensureTrialAdmin(): Promise<TrialAdminResult> {
    const email = (process.env.TRIAL_ADMIN_EMAIL || "admin.trial@sipena.id").trim().toLowerCase();
    const password = process.env.TRIAL_ADMIN_PASSWORD || "SipenaTrial2026!";
    const name = process.env.TRIAL_ADMIN_NAME || "Admin Trial SiPena";

    const now = new Date();
    const passwordHash = await hashPassword(password);

    const existingUser = await db.query.users.findFirst({
        where: eq(users.email, email),
    });

    let userId: string;
    let created = false;

    if (existingUser) {
        userId = existingUser.id;
        await db
            .update(users)
            .set({
                name,
                role: "admin",
                status: "active",
                isReviewer: true,
                emailVerified: true,
                avatarInitials: "AT",
                updatedAt: now,
            })
            .where(eq(users.id, userId));
    } else {
        userId = crypto.randomUUID();
        created = true;
        await db.insert(users).values({
            id: userId,
            name,
            email,
            emailVerified: true,
            role: "admin",
            status: "active",
            isReviewer: true,
            avatarInitials: "AT",
            skills: ["administrasi", "editor", "layout", "desain", "isbn", "qc", "distribusi"],
            createdAt: now,
            updatedAt: now,
        });
    }

    const existingAccount = await db.query.accounts.findFirst({
        where: and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")),
    });

    if (existingAccount) {
        await db
            .update(accounts)
            .set({
                password: passwordHash,
                updatedAt: now,
            })
            .where(eq(accounts.id, existingAccount.id));
    } else {
        await db.insert(accounts).values({
            id: crypto.randomUUID(),
            accountId: userId,
            providerId: "credential",
            userId,
            password: passwordHash,
            createdAt: now,
            updatedAt: now,
        });
    }

    return { email, password, name, userId, created };
}
