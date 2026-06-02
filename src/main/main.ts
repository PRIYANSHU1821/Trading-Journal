import { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage } from "electron";
import path from "node:path";
import fs from "node:fs";
import { initDatabase } from "../db/database";

function writeLog(message: string): void {
  try {
    const logPath = path.join(app.getPath("userData"), "tradelog-error.log");
    const line = `[${new Date().toISOString()}] ${message}\n`;
    fs.appendFileSync(logPath, line);
  } catch {
    // ignore log errors
  }
}
import type { CreateTradeInput, UpdateTradeInput } from "../types/trade";
import type {
  BackupPayload,
  CreateAccountInput,
  CreateDailyNoteInput,
  CreatePlaybookInput,
  CreateTagInput,
  CreateTradeRecordInput,
  TradeRecord,
  UpdateAccountInput,
  UpdateDailyNoteInput,
  UpdatePlaybookInput,
  UpdateTagInput
} from "../types/db";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

function createTrayIcon(): Tray {
  const iconPng =
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAQAAAC1+jfqAAAAmUlEQVR4AWP4DwUMDAxM/4eGhgaG/8fHxz8jIyP9////P5qYmBiG+R8YGLj5HxoaGv4fGxv7PzQ0NPI/MDAw8j8wMDDyP7CwsOQ/PDz8f2ho6P9nZ2f7f3BwsOI/PDx8H2BgYP9/f39f5ubm/o+Pj/8fHx//f3Nz8z8/P/ycnJ/9fX1//w8PD/y8vL/7GxsX8AAB8uC5fQ0dlyAAAAAElFTkSuQmCC";
  const image = nativeImage.createFromDataURL(`data:image/png;base64,${iconPng}`);
  return new Tray(image);
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    title: "Trading Journal",
    frame: process.platform === "win32" ? false : true,
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.on("maximize", () => {
    mainWindow?.webContents.send("window:maximizedChanged", true);
  });
  mainWindow.on("unmaximize", () => {
    mainWindow?.webContents.send("window:maximizedChanged", false);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL ?? "http://localhost:5173";
  if (process.env.NODE_ENV === "development") {
    void mainWindow.loadURL(devUrl);
  } else {
    // main.js is emitted to dist/main/main; renderer lives at dist/renderer.
    void mainWindow.loadFile(path.join(__dirname, "../../renderer/index.html"));
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createTradeReportHtml(trade: TradeRecord): string {
  const hasExit = trade.exitPrice !== null;
  const exitPrice = trade.exitPrice ?? trade.entryPrice;
  const exitMovedUp = exitPrice >= trade.entryPrice;
  const chart = hasExit
    ? `<svg viewBox="0 0 420 100" width="100%" height="100" role="img" aria-label="Trade price move">
        <line x1="20" y1="80" x2="400" y2="80" stroke="#d2d6dc" stroke-width="1" />
        <line x1="20" y1="20" x2="20" y2="80" stroke="#d2d6dc" stroke-width="1" />
        <polyline fill="none" stroke="#0ea5a5" stroke-width="3" points="40,60 210,${exitMovedUp ? "30" : "75"} 380,40" />
        <circle cx="40" cy="60" r="4" fill="#0ea5a5" />
        <circle cx="210" cy="${exitMovedUp ? "30" : "75"}" r="4" fill="#0ea5a5" />
        <text x="30" y="95" font-size="10" fill="#374151">Entry ${trade.entryPrice}</text>
        <text x="180" y="95" font-size="10" fill="#374151">Exit ${exitPrice}</text>
      </svg>`
    : "<p style=\"color:#6b7280\">Trade is still open. No close chart available yet.</p>";

  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Trade Report #${trade.id}</title>
      <style>
        body { font-family: Segoe UI, Arial, sans-serif; margin: 28px; color: #111827; }
        h1 { margin: 0 0 10px; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 18px; }
        .card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px 12px; }
        .label { color: #6b7280; font-size: 12px; }
        .value { font-weight: 600; }
        .notes { white-space: pre-wrap; line-height: 1.4; }
      </style>
    </head>
    <body>
      <h1>Trade Report</h1>
      <div class="label">Generated ${escapeHtml(new Date().toISOString())}</div>
      <div class="grid">
        <div class="card"><div class="label">Symbol</div><div class="value">${escapeHtml(trade.symbol)}</div></div>
        <div class="card"><div class="label">Direction</div><div class="value">${escapeHtml(trade.direction)}</div></div>
        <div class="card"><div class="label">Quantity</div><div class="value">${trade.quantity}</div></div>
        <div class="card"><div class="label">Status</div><div class="value">${escapeHtml(trade.status)}</div></div>
        <div class="card"><div class="label">Entry</div><div class="value">${trade.entryPrice} (${escapeHtml(trade.entryDate)})</div></div>
        <div class="card"><div class="label">Exit</div><div class="value">${trade.exitPrice ?? "-"} (${escapeHtml(trade.exitDate ?? "-")})</div></div>
        <div class="card"><div class="label">PnL</div><div class="value">${trade.pnl ?? "-"}</div></div>
        <div class="card"><div class="label">PnL %</div><div class="value">${trade.pnlPercent ?? "-"}</div></div>
      </div>
      <h2 style="margin-top:24px;">Price Move</h2>
      ${chart}
      <h2 style="margin-top:24px;">Notes</h2>
      <div class="card notes">${escapeHtml(trade.notes ?? "No notes")}</div>
    </body>
  </html>`;
}

process.on("uncaughtException", (error) => {
  writeLog(`Uncaught exception: ${String(error)}\n${error.stack ?? ""}`);
});

process.on("unhandledRejection", (reason) => {
  writeLog(`Unhandled rejection: ${String(reason)}`);
});

app.whenReady().then(() => {
  let db: ReturnType<typeof initDatabase>;
  try {
    db = initDatabase({ userDataPath: app.getPath("userData") });
    writeLog("Database initialized successfully");
  } catch (error) {
    writeLog(`FATAL: initDatabase failed: ${String(error)}`);
    dialog.showErrorBox("Trading Journal — Database Error", `Failed to open database:\n\n${String(error)}\n\nLog: ${path.join(app.getPath("userData"), "tradelog-error.log")}`);
    app.quit();
    return;
  }

  tray = createTrayIcon();
  tray.setToolTip("Trading Journal");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "Quick Add Trade",
        click: () => {
          if (!mainWindow) return;
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
          mainWindow.webContents.send("tray:quickAddTrade");
        }
      },
      {
        label: "Show App",
        click: () => {
          if (!mainWindow) return;
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      },
      {
        type: "separator"
      },
      {
        label: "Quit",
        click: () => app.quit()
      }
    ])
  );

  ipcMain.handle("trades:list", () => db.listTrades());
  ipcMain.handle("trades:create", (_, payload: CreateTradeInput) => db.createTrade(payload));
  ipcMain.handle("trades:update", (_, payload: UpdateTradeInput) => {
    db.updateTradeRecord(payload.id, {
      symbol: payload.symbol,
      direction: payload.side,
      entryDate: payload.openedAt,
      exitDate: payload.closedAt ?? null,
      entryPrice: payload.entryPrice,
      exitPrice: payload.exitPrice ?? null,
      quantity: payload.quantity,
      notes: payload.notes ?? null,
      status: payload.exitPrice == null ? "open" : "closed"
    });
  });
  ipcMain.handle("trades:summary", () => db.getSummary());
  ipcMain.handle("trades:listRecords", () => db.listTradeRecords());
  ipcMain.handle("trades:createRecord", (_, payload: CreateTradeRecordInput) => db.createTradeRecord(payload));
  ipcMain.handle("trades:deleteMany", (_, ids: number[]) => {
    for (const id of ids) {
      db.deleteTradeRecord(id);
    }
  });
  ipcMain.handle("dailyNotes:list", () => db.listDailyNotes());
  ipcMain.handle("dailyNotes:getByDate", (_, date: string) => db.getDailyNoteByDate(date));
  ipcMain.handle("dailyNotes:create", (_, payload: CreateDailyNoteInput) => db.createDailyNote(payload));
  ipcMain.handle("dailyNotes:update", (_, id: number, payload: UpdateDailyNoteInput) => db.updateDailyNote(id, payload));

  ipcMain.handle("playbooks:list", () => db.listPlaybooks());
  ipcMain.handle("playbooks:create", (_, payload: CreatePlaybookInput) => db.createPlaybook(payload));
  ipcMain.handle("playbooks:update", (_, id: number, payload: UpdatePlaybookInput) => db.updatePlaybook(id, payload));
  ipcMain.handle("playbooks:delete", (_, id: number) => {
    db.deletePlaybook(id);
  });

  ipcMain.handle("accounts:list", () => db.listAccounts());
  ipcMain.handle("accounts:create", (_, payload: CreateAccountInput) => db.createAccount(payload));
  ipcMain.handle("accounts:update", (_, id: number, payload: UpdateAccountInput) => db.updateAccount(id, payload));
  ipcMain.handle("accounts:delete", (_, id: number) => db.deleteAccount(id));

  ipcMain.handle("tags:list", () => db.listTags());
  ipcMain.handle("tags:create", (_, payload: CreateTagInput) => db.createTag(payload));
  ipcMain.handle("tags:update", (_, id: number, payload: UpdateTagInput) => db.updateTag(id, payload));
  ipcMain.handle("tags:delete", (_, id: number) => db.deleteTag(id));

  ipcMain.handle("backup:export", () => db.exportBackup());
  ipcMain.handle("backup:restore", (_, payload: BackupPayload) => {
    db.restoreBackup(payload);
  });

  ipcMain.handle("app:getDataFolder", () => app.getPath("userData"));
  ipcMain.handle("app:windowMinimize", () => {
    mainWindow?.minimize();
  });
  ipcMain.handle("app:windowToggleMaximize", () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle("app:windowClose", () => {
    mainWindow?.close();
  });
  ipcMain.handle("app:isWindowMaximized", () => {
    return mainWindow?.isMaximized() ?? false;
  });
  ipcMain.handle("app:pickFolder", async () => {
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, {
          title: "Pick data folder",
          properties: ["openDirectory", "createDirectory"]
        })
      : await dialog.showOpenDialog({
          title: "Pick data folder",
          properties: ["openDirectory", "createDirectory"]
        });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("exports:tradePdf", async (_, tradeId: number) => {
    const trade = db.getTradeRecordById(tradeId);
    if (!trade) {
      throw new Error("Trade not found");
    }

    const target = mainWindow
      ? await dialog.showSaveDialog(mainWindow, {
          title: "Export trade PDF",
          defaultPath: `trade-${tradeId}.pdf`,
          filters: [{ name: "PDF", extensions: ["pdf"] }]
        })
      : await dialog.showSaveDialog({
          title: "Export trade PDF",
          defaultPath: `trade-${tradeId}.pdf`,
          filters: [{ name: "PDF", extensions: ["pdf"] }]
        });
    if (target.canceled || !target.filePath) {
      return { canceled: true };
    }

    const tempWindow = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true
      }
    });
    try {
      const html = createTradeReportHtml(trade);
      await tempWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
      const pdf = await tempWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: "A4"
      });
      fs.writeFileSync(target.filePath, pdf);
      return { canceled: false, path: target.filePath };
    } finally {
      tempWindow.close();
    }
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  tray?.destroy();
  tray = null;
});
