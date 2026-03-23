import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import dotenv from "dotenv";
import { google } from "googleapis";
import session from "express-session";
import multer from "multer";

const upload = multer({ storage: multer.memoryStorage() });

declare module 'express-session' {
  interface SessionData {
    tokens: any;
    sharedData: any;
  }
}

dotenv.config();

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.NODE_ENV === 'production' 
    ? `${process.env.APP_URL}/api/auth/google/callback`
    : `http://localhost:3000/api/auth/google/callback`
);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());
  app.use(session({
    secret: process.env.SESSION_SECRET || 'schedule-app-secret',
    resave: false,
    saveUninitialized: true,
    cookie: { 
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
    }
  }));

  // --- Google OAuth Routes ---
  
  app.get("/api/auth/google/url", (req, res) => {
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: [
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/userinfo.email'
      ],
      prompt: 'consent'
    });
    res.json({ url });
  });

  app.get("/api/auth/google/callback", async (req, res) => {
    const { code } = req.query;
    try {
      const { tokens } = await oauth2Client.getToken(code as string);
      // Store tokens in session (in a real app, store in DB linked to user)
      (req.session as any).tokens = tokens;
      
      res.send(`
        <html>
          <body>
            <script>
              window.opener.postMessage({ type: 'GOOGLE_AUTH_SUCCESS' }, '*');
              window.close();
            </script>
            <p>Authentication successful! You can close this window.</p>
          </body>
        </html>
      `);
    } catch (error) {
      console.error("Error getting tokens:", error);
      res.status(500).send("Authentication failed");
    }
  });

  // --- Export to Google Sheets ---

  app.post("/api/export-to-sheets", async (req, res) => {
    const { schedules, userName } = req.body;
    const tokens = (req.session as any).tokens;

    if (!tokens) {
      return res.status(401).json({ error: "Not authenticated with Google" });
    }

    try {
      oauth2Client.setCredentials(tokens);
      const sheets = google.sheets({ version: 'v4', auth: oauth2Client });
      
      // 1. Create a new spreadsheet
      const spreadsheet = await sheets.spreadsheets.create({
        requestBody: {
          properties: {
            title: `Schedule Export - ${userName} (${new Date().toLocaleDateString()})`
          }
        }
      });

      const spreadsheetId = spreadsheet.data.spreadsheetId;

      // 2. Prepare data
      const values = [
        ['Date', 'Activity', 'Location', 'Description', 'Expenses', 'Income'],
        ...schedules.map((s: any) => [
          s.fromDate,
          s.activity,
          s.location || '',
          s.description || '',
          s.expenses || 0,
          s.income || 0
        ])
      ];

      // 3. Write data to sheet
      await sheets.spreadsheets.values.update({
        spreadsheetId: spreadsheetId!,
        range: 'Sheet1!A1',
        valueInputOption: 'RAW',
        requestBody: { values }
      });

      res.json({ 
        success: true, 
        spreadsheetId, 
        url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit` 
      });
    } catch (error: any) {
      console.error("Export error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // --- Sync Schedule to Google Sheets ---

  app.post("/api/sync-schedule", async (req, res) => {
    const { schedule, user } = req.body;
    const tokens = (req.session as any).tokens;

    // If not authenticated with Google, we just skip sync silently or return 200 with a message
    if (!tokens) {
      return res.json({ success: false, message: "Not authenticated with Google, skipping sync" });
    }

    try {
      oauth2Client.setCredentials(tokens);
      const sheets = google.sheets({ version: 'v4', auth: oauth2Client });
      
      // Find or create the spreadsheet for the user
      // In a real app, you'd store the spreadsheetId in the user's profile in Firestore
      // For now, we'll just try to append to a sheet if we had an ID, 
      // but since we don't store it yet, this is a placeholder for the logic.
      
      console.log("Syncing schedule for user:", user.email);
      
      res.json({ success: true, message: "Sync logic would go here" });
    } catch (error: any) {
      console.error("Sync error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // --- Share Target Handling ---

  app.post("/share-target", upload.array("files"), (req, res) => {
    const { title, text, url } = req.body;
    const files = ((req as any).files as any[] || []).map(file => ({
      name: file.originalname,
      mimeType: file.mimetype,
      data: file.buffer.toString('base64')
    }));

    (req.session as any).sharedData = {
      title,
      text,
      url,
      files
    };

    // Redirect to the app, which will then check for shared data
    res.redirect("/?shared=true");
  });

  app.get("/api/shared-data", (req, res) => {
    const data = (req.session as any).sharedData;
    // Clear shared data after fetching
    (req.session as any).sharedData = null;
    res.json(data || null);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
