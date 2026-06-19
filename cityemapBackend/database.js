const sqlite3 = require('sqlite3').verbose();
const path = require('path');
////
const db = new sqlite3.Database(path.join(__dirname, 'cityemap.db'));

db.serialize(() => {
  // جدول کاربران
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      nickname TEXT,
      phone_number TEXT UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // جدول ثبت احساسات با CHECK جدید
  db.run(`
    CREATE TABLE IF NOT EXISTS emotion_records (
      record_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      emotion TEXT CHECK(emotion IN ('شادی', 'خسته', 'عصبانیتت', 'غمگین', 'آرام', 'پرانرژی')),
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      location_name TEXT,
      is_anonymous BOOLEAN DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL
    )
  `);

  // جدول مسیرهای ذخیره شده
  db.run(`
    CREATE TABLE IF NOT EXISTS saved_routes (
      route_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      route_name TEXT,
      start_lat REAL,
      start_lng REAL,
      end_lat REAL,
      end_lng REAL,
      user_mood TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    )
  `);

  console.log('✅ دیتابیس و جدول‌ها آماده شدند.');
});


module.exports = db;