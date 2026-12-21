import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { hashPassword, verifyPassword as defaultVerifyPassword } from "better-auth/crypto";
import crypto from "crypto";
import os from "os";
import { db } from "./db";
import * as schema from "./db/schema";
import { sendPasswordResetEmail, sendVerificationEmail } from "./lib/resend";

export const auth = betterAuth({
    baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",
    session: {
        expiresIn: 60 * 60 * 4, // 4 jam (mencegah login nyangkut berhari-hari)
        updateAge: 60 * 60 * 1, // Diperpanjang 1 jam saat pengguna aktif
        cookieCache: {
            enabled: true,
            maxAge: 60 * 60 * 4,
        },
    },
    database: drizzleAdapter(db, {
        provider: "pg",
        schema: {
            user: schema.users,
            session: schema.sessions,
            account: schema.accounts,
            verification: schema.verifications,
        },
    }),
    emailVerification: {
        sendOnSignUp: true,
        autoSignInAfterVerification: false,
        sendVerificationEmail: async ({ user, url, token }) => {
            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5174";
            const verifyLink = `${frontendUrl}/verify-email?token=${token}&email=${encodeURIComponent(user.email)}`;
            await sendVerificationEmail(user.email, verifyLink, user.name);
        },
    },
    emailAndPassword: {
        enabled: true,
        requireEmailVerification: true,
        sendResetPassword: async ({ user, url, token }) => {
            const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5174";
            const resetLink = `${frontendUrl}/reset-password?token=${token}&email=${encodeURIComponent(user.email)}`;
            await sendPasswordResetEmail(user.email, resetLink);
        },
        password: {
            hash: (password: string) => hashPassword(password),
            verify: async ({ hash, password }: { hash: string; password: string }) => {
                // Mendukung hash legacy SHA-1 (40 karakter hex) dari sistem e-publishing lama
                if (/^[a-fA-F0-9]{40}$/.test(hash)) {
                    const sha1 = crypto.createHash("sha1").update(password).digest("hex").toUpperCase();
                    return hash.toUpperCase() === sha1;
                }
                // Standar Better-Auth (scrypt)
                return defaultVerifyPassword({ hash, password });
            },
        },
    },
    socialProviders: {
        google: {
            clientId: process.env.GOOGLE_CLIENT_ID as string,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
    },
    trustedOrigins: (() => {
        const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
        const origins = [
            frontendUrl,
            "http://192.168.40.37",
            "https://192.168.40.37",
            "http://192.168.40.37.nip.io",
            "https://192.168.40.37.nip.io",
            "https://press.perpusnas.go.id",
            "http://press.perpusnas.go.id",
            "https://manajemen-penerbitan.perpusnas.go.id",
            "http://manajemen-penerbitan.perpusnas.go.id",
            "https://sipena.perpusnas.go.id",
            "https://admin.sipena.perpusnas.go.id",
            "https://manajemen.sipena.perpusnas.go.id",
            ...(process.env.VERCEL_FRONTEND_URL ? [process.env.VERCEL_FRONTEND_URL] : []),
        ];
        // Tambahkan semua port localhost yang mungkin dipakai Vite saat dev
        for (let port = 5173; port <= 5180; port++) {
            origins.push(`http://localhost:${port}`);
        }
        // Di mode non-production, izinkan juga IP LAN lokal PC ini (untuk testing tim satu WiFi/LAN)
        if (process.env.NODE_ENV !== "production") {
            const nets = os.networkInterfaces();
            for (const ifaceList of Object.values(nets)) {
                for (const iface of ifaceList || []) {
                    if (iface.family === "IPv4" && !iface.internal) {
                        origins.push(`http://${iface.address}`);
                        for (let port = 5173; port <= 5180; port++) {
                            origins.push(`http://${iface.address}:${port}`);
                        }
                    }
                }
            }
        }
        // Tambahkan varian nip.io jika FRONTEND_URL berbasis IP
        const ipMatch = frontendUrl.match(/(\d+\.\d+\.\d+\.\d+)/);
        if (ipMatch) {
            const ip = ipMatch[1];
            origins.push(`http://${ip}.nip.io`);
            origins.push(`https://${ip}.nip.io`);
            origins.push(`http://${ip}`);
        }
        return origins;
    })(),
    user: {
        additionalFields: {
            role: {
                type: "string",
                defaultValue: "pengunjung",
                input: false,
            },
            status: {
                type: "string",
                defaultValue: "active",
                input: false,
            },
            isReviewer: {
                type: "boolean",
                defaultValue: false,
                input: false,
            },
            avatarInitials: {
                type: "string",
                required: false,
                input: false,
            },
            skills: {
                type: "string[]",
                required: false,
                input: false,
            },
            tempatLahir: { type: "string", required: false, input: true },
            tanggalLahir: { type: "string", required: false, input: true },
            pekerjaan: { type: "string", required: false, input: true },
            instansi: { type: "string", required: false, input: true },
            alamatLengkap: { type: "string", required: false, input: true },
            provinsi: { type: "string", required: false, input: true },
            kota: { type: "string", required: false, input: true },
            kecamatan: { type: "string", required: false, input: true },
            kelurahan: { type: "string", required: false, input: true },
            website: { type: "string", required: false, input: true },
            bio: { type: "string", required: false, input: true },
            profesi: { type: "string", required: false, input: true },
            domisili: { type: "string", required: false, input: true },
            karyaEksternal: { type: "string", required: false, input: true },
        },
    },
    advanced: (() => {
        const isHttps =
            (process.env.BETTER_AUTH_URL || "").startsWith("https://") ||
            (process.env.FRONTEND_URL || "").startsWith("https://") ||
            process.env.NODE_ENV === "production";
        return {
            useSecureCookies: isHttps,
            crossSubDomainCookies: {
                enabled: !isHttps,
            },
            defaultCookieAttributes: {
                sameSite: (isHttps ? "none" : "lax") as "none" | "lax",
                secure: isHttps,
                maxAge: 60 * 60 * 4, // 4 jam
            },
        };
    })(),
    onAPIError: {
        throw: false,
        onError: (error: any, ctx: any) => {
            console.error("[BetterAuth API Error]:", error?.message || error);
        },
    },
});
