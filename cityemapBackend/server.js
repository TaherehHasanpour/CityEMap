const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const db = require('./database');

dotenv.config();
////
const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ==========================================
// 📦 مسیر batch (دسته‌ای) - برای داده‌های آفلاین
// ==========================================
app.post("/api/emotions/batch", (req, res) => {
  const { records } = req.body;

  if (!records || !Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'لیست احساسات خالی است.' });
  }

  const query = `
    INSERT INTO emotion_records (emotion, latitude, longitude, location_name, is_anonymous, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `;

  let success = 0;
  let failed = 0;

  records.forEach(record => {
    db.run(query, [
      record.emotion,
      record.latitude,
      record.longitude,
      record.location_name || 'نقشه نشون',
      1,
      record.timestamp || new Date().toISOString()
    ], (err) => {
      if (err) {
        failed++;
        console.error('❌ خطا در ثبت رکورد:', err);
      } else {
        success++;
      }
    });
  });

  setTimeout(() => {
    res.json({
      success: true,
      message: `${success} رکورد با موفقیت ذخیره شد. ${failed} رکورد با خطا مواجه شد.`,
      successCount: success,
      errorCount: failed
    });
  }, 1000);
});

// ==========================================
// 🧠 API: ثبت احساس جدید
// ==========================================
app.post('/api/emotion', (req, res) => {
  const { 
    emotion, 
    latitude, 
    longitude, 
    location_name, 
    is_anonymous = true,
    nickname = null,
    phone_number = null
  } = req.body;

  // ✅ لیست کامل احساسات (هماهنگ با page1.html)
  const validEmotions = ['شادی', 'خسته', 'عصبانیتت', 'غمگین', 'آرام', 'پرانرژی'];
  
  if (!emotion || !validEmotions.includes(emotion)) {
    return res.status(400).json({ 
      error: `احساس نامعتبر است. احساسات مجاز: ${validEmotions.join(', ')}` 
    });
  }
  
  if (latitude === undefined || longitude === undefined) {
    return res.status(400).json({ error: 'مختصات جغرافیایی الزامی است.' });
  }

  let userId = null;

  const insertEmotion = (userId) => {
    const query = `
      INSERT INTO emotion_records (user_id, emotion, latitude, longitude, location_name, is_anonymous)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    db.run(query, [userId, emotion, latitude, longitude, location_name || null, is_anonymous ? 1 : 0], function(err) {
      if (err) {
        console.error('❌ خطا در ثبت احساس:', err);
        return res.status(500).json({ error: 'خطا در ثبت احساس.' });
      }
      res.status(201).json({
        success: true,
        record_id: this.lastID,
        message: `احساس "${emotion}" با موفقیت ثبت شد.`
      });
    });
  };

  if (phone_number) {
    db.get('SELECT user_id FROM users WHERE phone_number = ?', [phone_number], (err, row) => {
      if (err) {
        console.error('❌ خطا در جستجوی کاربر:', err);
        return res.status(500).json({ error: 'خطا در جستجوی کاربر.' });
      }
      if (row) {
        insertEmotion(row.user_id);
      } else {
        db.run('INSERT INTO users (nickname, phone_number) VALUES (?, ?)', [nickname || 'کاربر_ناشناس', phone_number], function(err) {
          if (err) {
            console.error('❌ خطا در ساخت کاربر:', err);
            return res.status(500).json({ error: 'خطا در ساخت کاربر.' });
          }
          insertEmotion(this.lastID);
        });
      }
    });
  } else {
    insertEmotion(null);
  }
});

// ==========================================
// 📋 دریافت تاریخچه یک کاربر بر اساس شماره موبایل
// ==========================================
app.get('/api/emotions/phone/:phone', (req, res) => {
  const { phone } = req.params;
  const { limit = 20 } = req.query;

  db.get('SELECT user_id FROM users WHERE phone_number = ?', [phone], (err, row) => {
    if (err) {
      console.error('❌ خطا:', err);
      return res.status(500).json({ error: 'خطا در جستجوی کاربر.' });
    }
    if (!row) {
      return res.status(404).json({ error: 'کاربر پیدا نشد.' });
    }

    const query = `
      SELECT 
        record_id,
        emotion,
        latitude,
        longitude,
        location_name,
        is_anonymous,
        created_at
      FROM emotion_records
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `;

    db.all(query, [row.user_id, parseInt(limit)], (err, rows) => {
      if (err) {
        console.error('❌ خطا در دریافت تاریخچه:', err);
        return res.status(500).json({ error: 'خطا در دریافت تاریخچه.' });
      }

      res.json({
        success: true,
        user_id: row.user_id,
        count: rows.length,
        records: rows
      });
    });
  });
});

// ==========================================
// 📊 API: دریافت احساسات یک منطقه (با شعاع)
// ==========================================
app.get('/api/emotions/nearby', (req, res) => {
  const { lat, lng, radius = 500 } = req.query;

  if (!lat || !lng) {
    return res.status(400).json({ error: 'مختصات مرکز (lat, lng) الزامی است.' });
  }

  const latNum = parseFloat(lat);
  const lngNum = parseFloat(lng);
  const radiusNum = parseFloat(radius);

  const degreeRadius = radiusNum / 111000;

  const query = `
    SELECT 
      record_id,
      emotion,
      latitude,
      longitude,
      location_name,
      is_anonymous,
      created_at
    FROM emotion_records
    WHERE 
      latitude BETWEEN ? AND ?
      AND longitude BETWEEN ? AND ?
    ORDER BY created_at DESC
    LIMIT 100
  `;

  db.all(query, [
    latNum - degreeRadius, 
    latNum + degreeRadius,
    lngNum - degreeRadius, 
    lngNum + degreeRadius
  ], (err, rows) => {
    if (err) {
      console.error('❌ خطا در دریافت احساسات:', err);
      return res.status(500).json({ error: 'خطا در دریافت احساسات.' });
    }

    const stats = {};
    rows.forEach(row => {
      stats[row.emotion] = (stats[row.emotion] || 0) + 1;
    });

    res.json({
      success: true,
      count: rows.length,
      stats: stats,
      records: rows
    });
  });
});

// ==========================================
// 📈 API: دریافت آمار کلی احساسات
// ==========================================
app.get('/api/emotions/stats', (req, res) => {
  const query = `
    SELECT 
      emotion,
      COUNT(*) as count
    FROM emotion_records
    WHERE created_at >= datetime('now', '-7 days')
    GROUP BY emotion
    ORDER BY count DESC
  `;

  db.all(query, [], (err, rows) => {
    if (err) {
      console.error('❌ خطا در دریافت آمار:', err);
      return res.status(500).json({ error: 'خطا در دریافت آمار.' });
    }

    const total = rows.reduce((sum, row) => sum + row.count, 0);
    const stats = {};
    rows.forEach(row => {
      stats[row.emotion] = {
        count: row.count,
        percentage: total > 0 ? ((row.count / total) * 100).toFixed(1) : 0
      };
    });

    res.json({
      success: true,
      total: total,
      stats: stats
    });
  });
});

// ==========================================
// 🏥 API: بررسی سلامت سرویس
// ==========================================
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    service: 'CityEmap Backend'
  });
});

// ==========================================
// 🚀 راه‌اندازی سرور
// ==========================================
app.listen(PORT, () => {
  console.log(`✅ سرور CityEmap در حال اجرا روی پورت ${PORT}`);
  console.log(`📌 آدرس: http://localhost:${PORT}`);
  console.log(`📊 API Health: http://localhost:${PORT}/api/health`);
});