import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { ensureTrialAdmin } from "../src/utils/trialAdminSeed";

async function main() {
    try {
        const result = await ensureTrialAdmin();
        console.log(
            result.created
                ? "[seed:trial-admin] Akun dummy Admin Trial berhasil DIBUAT!"
                : "[seed:trial-admin] Akun dummy Admin Trial sudah ada, berhasil DIPERBARUI!"
        );
        console.log(`  Email    : ${result.email}`);
        console.log(`  Password : ${result.password}`);
        console.log(`  Role     : admin (Super Admin + Reviewer, status: active, emailVerified: true)`);
        process.exit(0);
    } catch (err) {
        console.error("[seed:trial-admin] Gagal membuat akun dummy:", err);
        process.exit(1);
    }
}

main();
