-- =====================================================================
-- Idempotent Schema Sync Migration (2026-12-02)
-- Đồng bộ hoàn toàn migration với prisma/schema.prisma cho cả DB mới (Docker)
-- và DB hiện có (Neon Cloud) mà không gây lỗi hay mất dữ liệu.
-- =====================================================================

-- 1. Tạo enum fuel_type nếu chưa tồn tại
DO $$
BEGIN
    CREATE TYPE "fuel_type" AS ENUM ('GASOLINE', 'DIESEL', 'ELECTRIC');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- 2. Cập nhật ràng buộc unique bảng users: cho phép cùng SĐT/Email với role khác nhau
DROP INDEX IF EXISTS "users_phone_key";
DROP INDEX IF EXISTS "users_email_key";
CREATE UNIQUE INDEX IF NOT EXISTS "users_phone_role_key" ON "users"("phone", "role");
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_role_key" ON "users"("email", "role");

-- 3. Bổ sung các cột nhiên liệu, đăng kiểm và xóa mềm cho bảng vehicles
ALTER TABLE "vehicles"
    ADD COLUMN IF NOT EXISTS "fuel_type" "fuel_type" NOT NULL DEFAULT 'GASOLINE',
    ADD COLUMN IF NOT EXISTS "fuel_consumption" DOUBLE PRECISION NOT NULL DEFAULT 7.0,
    ADD COLUMN IF NOT EXISTS "fuel_photo_url" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "inspection_photo_url" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "inspection_expiry_date" TIMESTAMP(6),
    ADD COLUMN IF NOT EXISTS "is_deleted" BOOLEAN NOT NULL DEFAULT false;

-- 4. Bổ sung các cột ước tính nhiên liệu cho bảng trips
ALTER TABLE "trips"
    ADD COLUMN IF NOT EXISTS "estimated_fuel_cost" DOUBLE PRECISION DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "fuel_price" DOUBLE PRECISION DEFAULT 0;

-- 5. Bổ sung cột chi phí chia sẻ nhiên liệu cho bảng transport_requests
ALTER TABLE "transport_requests"
    ADD COLUMN IF NOT EXISTS "shared_fuel_cost" DOUBLE PRECISION DEFAULT 0;
