import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v2 as cloudinary } from 'cloudinary';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendDir = path.resolve(__dirname, '..');
const projectRoot = path.resolve(backendDir, '..');

dotenv.config({ path: path.join(backendDir, '.env') });

const prisma = new PrismaClient();

function resolveLocalUploadFile(relativeUrl: string): string | null {
  const filename = path.basename(relativeUrl);
  const directPath = path.join(backendDir, process.env.UPLOAD_DIR || 'uploads', filename);
  if (fs.existsSync(directPath)) return directPath;

  // Fallback: tìm trong thư mục backups/pre-deploy-*/uploads
  const backupsRoot = path.join(projectRoot, 'backups');
  if (fs.existsSync(backupsRoot)) {
    const dirs = fs
      .readdirSync(backupsRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith('pre-deploy-'))
      .map((d) => d.name)
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidate = path.join(backupsRoot, dir, 'uploads', filename);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

async function main() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  const folder = process.env.CLOUDINARY_FOLDER?.trim() || 'gox';

  if (!cloudName || !apiKey || !apiSecret) {
    console.error('❌ Thiếu thông tin cấu hình Cloudinary trong backend/.env:');
    console.error('   Vui lòng thêm CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET rồi chạy lại.');
    process.exit(1);
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  console.log(`[Migrate] Bắt đầu quét đường dẫn /uploads/... trong CSDL để di trú lên Cloudinary (${cloudName})...`);

  const uploadedCache = new Map<string, string>();
  const missingFiles: string[] = [];

  async function migrateUrl(url: string | null | undefined, subfolder: string): Promise<string | null> {
    if (!url || !url.startsWith('/uploads/')) return null;

    if (uploadedCache.has(url)) {
      return uploadedCache.get(url)!;
    }

    const localPath = resolveLocalUploadFile(url);
    if (!localPath) {
      missingFiles.push(url);
      return null;
    }

    const baseName = path.basename(localPath, path.extname(localPath));
    const res = await cloudinary.uploader.upload(localPath, {
      folder: `${folder}/${subfolder}`,
      public_id: baseName,
      overwrite: true,
      resource_type: 'image',
    });

    uploadedCache.set(url, res.secure_url);
    console.log(`  ✓ ${url} -> ${res.secure_url}`);
    return res.secure_url;
  }

  let updatedUsers = 0;
  let updatedVehicles = 0;
  let updatedPackages = 0;

  // 1. Di trú ảnh đại diện người dùng (users.avatar_url)
  const users = await prisma.user.findMany({
    where: { avatar_url: { startsWith: '/uploads/' } },
    select: { id: true, avatar_url: true },
  });
  for (const u of users) {
    const newUrl = await migrateUrl(u.avatar_url, 'avatars');
    if (newUrl) {
      await prisma.user.update({ where: { id: u.id }, data: { avatar_url: newUrl } });
      updatedUsers++;
    }
  }

  // 2. Di trú ảnh phương tiện, đăng kiểm, đồng hồ nhiên liệu (vehicles)
  const vehicles = await prisma.vehicle.findMany({
    where: {
      OR: [
        { photo_url: { startsWith: '/uploads/' } },
        { fuel_photo_url: { startsWith: '/uploads/' } },
        { inspection_photo_url: { startsWith: '/uploads/' } },
      ],
    },
    select: { id: true, photo_url: true, fuel_photo_url: true, inspection_photo_url: true },
  });
  for (const v of vehicles) {
    const nextPhoto = await migrateUrl(v.photo_url, 'vehicles');
    const nextFuel = await migrateUrl(v.fuel_photo_url, 'vehicles');
    const nextInspection = await migrateUrl(v.inspection_photo_url, 'vehicles');

    const patch: Record<string, string> = {};
    if (nextPhoto) patch.photo_url = nextPhoto;
    if (nextFuel) patch.fuel_photo_url = nextFuel;
    if (nextInspection) patch.inspection_photo_url = nextInspection;

    if (Object.keys(patch).length > 0) {
      await prisma.vehicle.update({ where: { id: v.id }, data: patch });
      updatedVehicles++;
    }
  }

  // 3. Di trú ảnh kiện hàng (package_items.photo_url)
  const packages = await prisma.packageItem.findMany({
    where: { photo_url: { startsWith: '/uploads/' } },
    select: { id: true, photo_url: true },
  });
  for (const p of packages) {
    const newUrl = await migrateUrl(p.photo_url, 'packages');
    if (newUrl) {
      await prisma.packageItem.update({ where: { id: p.id }, data: { photo_url: newUrl } });
      updatedPackages++;
    }
  }

  console.log('\n[Migrate] Hoàn tất di trú ảnh lên Cloudinary!');
  console.log(
    JSON.stringify(
      {
        uniqueImagesUploaded: uploadedCache.size,
        updatedUsers,
        updatedVehicles,
        updatedPackages,
        missingFilesCount: missingFiles.length,
        missingFiles,
      },
      null,
      2
    )
  );
}

main()
  .catch((err) => {
    console.error('[Migrate] Lỗi khi di trú ảnh:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
