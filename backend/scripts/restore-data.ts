import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(backendDir, '.env') });

const prisma = new PrismaClient();

function toBigIntOrNull(v: unknown): bigint | null {
  if (v === null || v === undefined) return null;
  return BigInt(String(v));
}

function toDateOrNull(v: unknown): Date | null {
  if (v === null || v === undefined) return null;
  return new Date(String(v));
}

async function main() {
  const targetArg = process.argv[2];
  if (!targetArg) {
    console.error('Cách dùng: npx tsx scripts/restore-data.ts <duong-dan-toi-database_backup.json>');
    process.exit(1);
  }

  const backupFile = path.resolve(process.cwd(), targetArg);
  if (!fs.existsSync(backupFile)) {
    console.error(`Không tìm thấy file sao lưu: ${backupFile}`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
  const data = raw.data;
  if (!data) {
    console.error('Định dạng file sao lưu không hợp lệ (thiếu trường data).');
    process.exit(1);
  }

  console.log(`[Restore] Bắt đầu khôi phục dữ liệu từ: ${backupFile}`);

  await prisma.$transaction(async (tx) => {
    // Xóa theo thứ tự ngược khóa ngoại
    await tx.$executeRawUnsafe(
      'TRUNCATE TABLE audit_logs, notifications, incident_reports, violations, package_items, transport_requests, trips, vehicles, users RESTART IDENTITY CASCADE;'
    );

    if (data.users?.length) {
      await tx.user.createMany({
        data: data.users.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          locked_until: toDateOrNull(r.locked_until),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.vehicles?.length) {
      await tx.vehicle.createMany({
        data: data.vehicles.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          driver_id: BigInt(r.driver_id),
          inspection_expiry_date: toDateOrNull(r.inspection_expiry_date),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.trips?.length) {
      await tx.trip.createMany({
        data: data.trips.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          driver_id: BigInt(r.driver_id),
          vehicle_id: BigInt(r.vehicle_id),
          departure_time: new Date(r.departure_time),
          eta: new Date(r.eta),
          started_at: toDateOrNull(r.started_at),
          completed_at: toDateOrNull(r.completed_at),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.transport_requests?.length) {
      await tx.transportRequest.createMany({
        data: data.transport_requests.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          trip_id: BigInt(r.trip_id),
          user_id: BigInt(r.user_id),
          decided_at: toDateOrNull(r.decided_at),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.package_items?.length) {
      await tx.packageItem.createMany({
        data: data.package_items.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          request_id: BigInt(r.request_id),
        })),
      });
    }

    if (data.violations?.length) {
      await tx.violation.createMany({
        data: data.violations.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          user_id: BigInt(r.user_id),
          week_start: new Date(r.week_start),
          lock_until: toDateOrNull(r.lock_until),
          revoked_at: toDateOrNull(r.revoked_at),
          revoked_by: toBigIntOrNull(r.revoked_by),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.incident_reports?.length) {
      await tx.incidentReport.createMany({
        data: data.incident_reports.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          reporter_id: BigInt(r.reporter_id),
          trip_id: toBigIntOrNull(r.trip_id),
          request_id: toBigIntOrNull(r.request_id),
          handled_by: toBigIntOrNull(r.handled_by),
          created_at: new Date(r.created_at),
          updated_at: toDateOrNull(r.updated_at),
        })),
      });
    }

    if (data.notifications?.length) {
      await tx.notification.createMany({
        data: data.notifications.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          user_id: BigInt(r.user_id),
          ref_id: toBigIntOrNull(r.ref_id),
          created_at: new Date(r.created_at),
        })),
      });
    }

    if (data.audit_logs?.length) {
      await tx.auditLog.createMany({
        data: data.audit_logs.map((r: any) => ({
          ...r,
          id: BigInt(r.id),
          actor_id: toBigIntOrNull(r.actor_id),
          target_id: toBigIntOrNull(r.target_id),
          created_at: new Date(r.created_at),
        })),
      });
    }

    // Đồng bộ lại toàn bộ auto-increment sequence để bản ghi mới không trùng ID
    const tableNames = [
      'users',
      'vehicles',
      'trips',
      'transport_requests',
      'package_items',
      'violations',
      'incident_reports',
      'notifications',
      'audit_logs',
    ];
    for (const tbl of tableNames) {
      await tx.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"${tbl}"', 'id'), COALESCE((SELECT MAX(id) FROM "${tbl}"), 1), true);`
      );
    }
  });

  console.log('[Restore] Khôi phục thành công toàn bộ dữ liệu và đồng bộ sequence!');
}

main()
  .catch((err) => {
    console.error('[Restore] Lỗi khi khôi phục dữ liệu:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
