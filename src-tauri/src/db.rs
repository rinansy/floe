use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DbAgendaItem {
    pub id: String,
    pub date_key: String,
    pub time: String,
    pub text: String,
    pub status: i32, // 0 = uncheck, 1 = in_progress, 2 = checked
    pub created_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DbTodoItem {
    pub id: String,
    pub text: String,
    pub status: i32, // 0 = uncheck, 1 = in_progress, 2 = checked
}


#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SheetPosition {
    pub x: f64,
    pub y: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct SheetSize {
    pub width: f64,
    pub height: f64,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct DbNoteSheet {
    pub id: String,
    pub title: String,
    pub items: Vec<DbTodoItem>,
    #[serde(rename = "isDetached")]
    pub is_detached: bool,
    #[serde(default)]
    pub position: Option<SheetPosition>,
    #[serde(default)]
    pub size: Option<SheetSize>,
}

pub fn get_db_path() -> PathBuf {
    let dir = crate::get_documents_dir().join("Floe");
    let _ = std::fs::create_dir_all(&dir);
    dir.join("floe.db")
}

pub fn open_db() -> Result<Connection, String> {
    let path = get_db_path();
    let conn = Connection::open(path).map_err(|e| format!("Failed to open DB: {}", e))?;

    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS agenda_items (
            id TEXT PRIMARY KEY,
            date_key TEXT NOT NULL,
            time TEXT NOT NULL,
            text TEXT NOT NULL,
            status INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_agenda_date ON agenda_items(date_key);

        CREATE TABLE IF NOT EXISTS note_sheets (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            is_detached INTEGER NOT NULL DEFAULT 0,
            pos_x REAL,
            pos_y REAL,
            width REAL,
            height REAL,
            order_idx INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS todo_items (
            id TEXT PRIMARY KEY,
            sheet_id TEXT NOT NULL,
            text TEXT NOT NULL,
            status INTEGER NOT NULL DEFAULT 0,
            order_idx INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_todo_sheet ON todo_items(sheet_id);
        ",
    )
    .map_err(|e| format!("Failed to initialize DB schema: {}", e))?;

    // Auto-migrate if width/height columns don't exist yet on note_sheets
    let _ = conn.execute("ALTER TABLE note_sheets ADD COLUMN width REAL", []);
    let _ = conn.execute("ALTER TABLE note_sheets ADD COLUMN height REAL", []);

    Ok(conn)
}

#[tauri::command]
pub fn db_get_agenda() -> Result<Vec<DbAgendaItem>, String> {
    let conn = open_db()?;
    let mut stmt = conn
        .prepare("SELECT id, date_key, time, text, status, created_at FROM agenda_items ORDER BY created_at ASC")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(DbAgendaItem {
                id: row.get(0)?,
                date_key: row.get(1)?,
                time: row.get(2)?,
                text: row.get(3)?,
                status: row.get(4)?,
                created_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut list = Vec::new();
    for r in rows {
        if let Ok(item) = r {
            list.push(item);
        }
    }
    Ok(list)
}

#[tauri::command]
pub fn db_save_agenda_item(item: DbAgendaItem) -> Result<(), String> {
    let conn = open_db()?;
    conn.execute(
        "INSERT OR REPLACE INTO agenda_items (id, date_key, time, text, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![item.id, item.date_key, item.time, item.text, item.status, item.created_at],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_delete_agenda_item(id: String) -> Result<(), String> {
    let conn = open_db()?;
    conn.execute("DELETE FROM agenda_items WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_set_agenda_status(id: String, status: i32) -> Result<(), String> {
    let conn = open_db()?;
    conn.execute(
        "UPDATE agenda_items SET status = ?1 WHERE id = ?2",
        params![status, id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_get_sheets() -> Result<Vec<DbNoteSheet>, String> {
    let conn = open_db()?;
    let mut stmt = conn
        .prepare("SELECT id, title, is_detached, pos_x, pos_y, width, height FROM note_sheets ORDER BY order_idx ASC")
        .map_err(|e| e.to_string())?;

    let sheet_rows = stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            let title: String = row.get(1)?;
            let is_detached_int: i32 = row.get(2)?;
            let pos_x: Option<f64> = row.get(3)?;
            let pos_y: Option<f64> = row.get(4)?;
            let width: Option<f64> = row.get(5)?;
            let height: Option<f64> = row.get(6)?;

            let position = match (pos_x, pos_y) {
                (Some(x), Some(y)) => Some(SheetPosition { x, y }),
                _ => None,
            };

            let size = match (width, height) {
                (Some(w), Some(h)) => Some(SheetSize { width: w, height: h }),
                _ => None,
            };

            Ok((id, title, is_detached_int != 0, position, size))
        })
        .map_err(|e| e.to_string())?;

    let mut sheets = Vec::new();
    for s_res in sheet_rows {
        if let Ok((id, title, is_detached, position, size)) = s_res {
            let mut item_stmt = conn
                .prepare("SELECT id, text, status FROM todo_items WHERE sheet_id = ?1 ORDER BY order_idx ASC")
                .map_err(|e| e.to_string())?;

            let item_rows = item_stmt
                .query_map(params![id], |row| {
                    Ok(DbTodoItem {
                        id: row.get(0)?,
                        text: row.get(1)?,
                        status: row.get(2)?,
                    })
                })
                .map_err(|e| e.to_string())?;

            let mut items = Vec::new();
            for i_res in item_rows {
                if let Ok(item) = i_res {
                    items.push(item);
                }
            }

            sheets.push(DbNoteSheet {
                id,
                title,
                items,
                is_detached,
                position,
                size,
            });
        }
    }

    Ok(sheets)
}

#[tauri::command]
pub fn db_save_sheets(sheets: Vec<DbNoteSheet>) -> Result<(), String> {
    let mut conn = open_db()?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    tx.execute("DELETE FROM todo_items", [])
        .map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM note_sheets", [])
        .map_err(|e| e.to_string())?;

    for (s_idx, s) in sheets.iter().enumerate() {
        let (pos_x, pos_y) = match &s.position {
            Some(p) => (Some(p.x), Some(p.y)),
            None => (None, None),
        };
        let (width, height) = match &s.size {
            Some(sz) => (Some(sz.width), Some(sz.height)),
            None => (None, None),
        };

        tx.execute(
            "INSERT INTO note_sheets (id, title, is_detached, pos_x, pos_y, width, height, order_idx) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![s.id, s.title, if s.is_detached { 1 } else { 0 }, pos_x, pos_y, width, height, s_idx as i32],
        )
        .map_err(|e| e.to_string())?;

        for (i_idx, item) in s.items.iter().enumerate() {
            tx.execute(
                "INSERT INTO todo_items (id, sheet_id, text, status, order_idx) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![item.id, s.id, item.text, item.status, i_idx as i32],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}
