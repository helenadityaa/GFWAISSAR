# 📋 REQUIREMENTS - Samudra Aya Data Dashboard

## 🖥️ System Requirements

### Minimum
- **OS**: Windows 10+, macOS 10.15+, Linux (Ubuntu 18.04+)
- **RAM**: 4 GB
- **Disk**: 5 GB (project + SAR dataset)
- **CPU**: Dual-core 2.0 GHz minimum

### Recommended
- **OS**: Windows 11, macOS 12+, Ubuntu 20.04+
- **RAM**: 8+ GB
- **Disk**: 10+ GB SSD
- **CPU**: Quad-core 3.0 GHz+
- **Internet**: 10 Mbps (untuk testing only)

---

## 📦 Software Requirements

### **WAJIB (Required)**
- **Node.js**: v18.0.0 atau lebih tinggi
  - Check: `node --version`
  - Download: https://nodejs.org/ (LTS recommended)
  
- **npm**: v9.0.0 atau lebih tinggi
  - Check: `npm --version`
  - Sudah termasuk di Node.js

### **OPTIONAL tapi RECOMMENDED**
- **Git**: v2.30+
  - Untuk version control
  - Download: https://git-scm.com/

- **VS Code**: v1.80+
  - Code editor recommended
  - Extensions: TypeScript, Prettier, ESLint

---

## 📂 Data Requirements

### SAR Dataset (WAJIB)
**Folder**: `FULL_FISHING_64_FINAL/`

Harus ada di root project:
```
d:\FIFI\samudra-aya-data-main\
├── FULL_FISHING_64_FINAL/
│   ├── metadata/
│   │   ├── metadata.csv (232 detections)
│   │   ├── dataset_metadata.json
│   │   ├── dataset_metadata.csv
│   │   ├── crop_manifest.csv
│   │   ├── patch_cal_manifest.csv
│   │   ├── patch_rgb_manifest.csv
│   │   └── patch_uint8_manifest.csv
│   ├── Patch_RGB/ (232 VV images)
│   ├── Patch_Cal/ (calibration data)
│   ├── Patch_Uint8/ (uint8 format)
│   └── XML/ (metadata files)
```

### Size Requirement
- **metadata.csv**: ~50 KB
- **Patch_RGB/** images: ~3.5 GB (464 files × 7-8 MB each)
- **Total**: ~3.6 GB

### Status: ✅ SUDAH ADA
- ✅ 232 SAR detections
- ✅ 464 patch images (232 VV + 232 VH pairs)
- ✅ All metadata files present

---

## 🔧 npm Dependencies

### Sudah Terinstall (88 packages)
```
✅ react@19.2.0
✅ react-dom@19.2.0
✅ typescript@5.8.3
✅ vite@7.3.1
✅ tailwindcss@4.2.1
✅ @tanstack/react-router@1.86.0
✅ react-leaflet@5.2.3
✅ leaflet@1.9.4
✅ @radix-ui/* (15 packages)
✅ recharts@2.14.7
✅ sonner@1.7.2
✅ class-variance-authority@0.7.0
✅ clsx@2.1.1
✅ tailwind-merge@2.6.0
```

### Cara Install Ulang (jika perlu)
```bash
npm install
```

### Check Dependencies
```bash
npm list
```

### Update ke Versi Terbaru
```bash
npm update
```

---

## 🌐 Network Requirements

### Ports
- **Development**: Port `5173` (Vite dev server)
- **API**: Port `5173` (sama dengan dev server)
- **Status**: ✅ Ports available di development

### Internet Connection
- **Development**: Tidak wajib (local only)
- **Production**: Untuk update/deployment only

---

## 💾 Disk Space

| Item | Size | Status |
|------|------|--------|
| Project Source Code | ~500 KB | ✅ |
| node_modules/ | ~800 MB | ✅ |
| FULL_FISHING_64_FINAL/ | ~3.6 GB | ✅ |
| dist/ (build) | ~100 MB | Generated on build |
| **TOTAL** | **~4.5 GB** | |

---

## 🧠 RAM Usage

| Activity | RAM Required |
|----------|-------------|
| Development Server (`npm run dev`) | ~400-500 MB |
| Build (`npm run build`) | ~600-800 MB |
| Browser + Dashboard | ~300-400 MB |
| **Total During Development** | **~1-1.5 GB** |

**Headroom Recommended**: 2-3 GB available

---

## 🔐 Permissions

### Windows
- ✅ Read access to `FULL_FISHING_64_FINAL/`
- ✅ Write access to project folder (untuk build cache)
- ✅ Port 5173 not blocked by firewall

### macOS/Linux
```bash
# Jika error permission, jalankan:
chmod -R 755 FULL_FISHING_64_FINAL/
```

---

## 📋 Pre-Run Checklist

Sebelum `npm run dev`, pastikan:

- [ ] Node.js v18+ installed
- [ ] npm v9+ installed
- [ ] Berada di folder: `d:\FIFI\samudra-aya-data-main`
- [ ] `npm install` sudah jalan (status: ✅ done)
- [ ] `FULL_FISHING_64_FINAL/` folder ada dengan data lengkap
- [ ] Port 5173 tersedia (tidak digunakan aplikasi lain)
- [ ] RAM tersedia minimal 2 GB
- [ ] Disk space tersedia minimal 5 GB

---

## ✅ Verification Commands

```bash
# Check Node.js
node --version

# Check npm
npm --version

# Check npm packages
npm list

# Check if SAR data exists
Test-Path FULL_FISHING_64_FINAL/metadata/metadata.csv

# Check if node_modules installed
Test-Path node_modules

# List SAR images
Get-ChildItem FULL_FISHING_64_FINAL/Patch_RGB/ -Filter "*.png" | Measure-Object
```

---

## 🚀 Ready to Run?

Jika semua requirements terpenuhi ✅

**Jalankan:**
```bash
npm run dev
```

**Buka di browser:**
```
http://localhost:5173
```

---

## ❓ Troubleshooting

### Error: "Node not found"
```bash
# Install Node.js dari https://nodejs.org
# Restart terminal setelah install
```

### Error: "EACCES: permission denied"
```bash
# Windows PowerShell as Admin
# macOS/Linux:
sudo chown -R $USER:$USER .
```

### Error: "Port 5173 already in use"
```bash
# Kill process using port
# Windows:
netstat -ano | findstr :5173
taskkill /PID <PID> /F

# macOS/Linux:
lsof -i :5173
kill -9 <PID>
```

### Error: "Cannot find SAR dataset"
```bash
# Pastikan folder struktur:
# d:\FIFI\samudra-aya-data-main\FULL_FISHING_64_FINAL\metadata\metadata.csv
```

### High RAM/CPU usage
- Close other applications
- Increase swap/virtual memory
- Use `npm run build` untuk production (lebih efficient)

---

## 📞 Support

Untuk issues, check:
1. **README.md** - General quick start
2. **docs/KALMAN_SAR_FUSION.md** - Technical details
3. **IMPLEMENTATION_SUMMARY.md** - Architecture
4. **Terminal output** - Error messages

---

**Last Updated**: June 2, 2026  
**Status**: ✅ All requirements ready
