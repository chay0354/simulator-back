import "dotenv/config";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors({ origin: process.env.FRONT_URL || "http://localhost:3000" }));
app.use(express.json());

const supabase = createClient(
  process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY
);

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/sessions", async (req, res) => {
  try {
    console.log(`[${new Date().toISOString()}] GET /api/sessions – fetching list`);
    const { data, error } = await supabase
      .from("evaluation_sessions")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[api/sessions] list error:", error);
      res.status(500).json({ error: error.message });
      return;
    }
    const list = data ?? [];
    console.log(`[${new Date().toISOString()}] GET /api/sessions – returning ${list.length} session(s)`);
    res.json(list);
  } catch (e) {
    console.error("[api/sessions] error:", e);
    res.status(500).json({ error: e?.message || "Server error" });
  }
});

app.post("/api/evaluations", async (req, res) => {
  try {
    const body = req.body;
    const { data, error } = await supabase.from("evaluations").insert(body).select("id").single();
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.log(`[${new Date().toISOString()}] evaluation created id=${data?.id}`);
    res.status(201).json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/sessions/activity", (req, res) => {
  const { sessionId, step_reached, action, decile, score } = req.body || {};
  const ts = new Date().toISOString();
  const extra = action === "complete" && decile != null ? ` decile=${decile} score=${score}` : "";
  console.log(`[${ts}] session ${action || "update"} step_reached=${step_reached} sessionId=${sessionId ?? "new"}${extra}`);
  res.status(200).json({ ok: true });
});

app.post("/api/sessions/upsert", async (req, res) => {
  const ts = new Date().toISOString();
  try {
    const { sessionId, step_reached, form_data, completed, decile, score } = req.body || {};
    console.log(`[${ts}] POST /api/sessions/upsert – step_reached=${step_reached} sessionId=${sessionId ?? "—"} completed=${completed}`);
    if (step_reached == null || form_data == null) {
      console.warn(`[${ts}] upsert rejected: step_reached and form_data required`);
      res.status(400).json({ error: "step_reached and form_data required" });
      return;
    }
    let idToUse = sessionId;
    if (idToUse) {
      const { data: updated, error } = await supabase
        .from("evaluation_sessions")
        .update({
          step_reached: Number(step_reached),
          form_data,
          ...(completed !== undefined && { completed: !!completed }),
          ...(decile != null && { decile: Number(decile) }),
          ...(score != null && { score: Number(score) }),
        })
        .eq("id", idToUse)
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[sessions/upsert] update error:", error);
        res.status(400).json({ error: error.message });
        return;
      }
      if (!updated) {
        console.log(`[${ts}] upsert – session id=${idToUse} not found (stale), inserting new row`);
        idToUse = null;
      } else {
        console.log(`[${ts}] session updated id=${idToUse} step=${step_reached}`);
        res.status(200).json({ ok: true, id: idToUse });
        return;
      }
    }
    if (!idToUse) {
      const insertPayload = {
        step_reached: Number(step_reached),
        completed: completed === true,
        form_data,
        ...(decile != null && { decile: Number(decile) }),
        ...(score != null && { score: Number(score) }),
      };
      console.log(`[${ts}] upsert – inserting new session`);
      const { data, error } = await supabase
        .from("evaluation_sessions")
        .insert(insertPayload)
        .select("id")
        .single();
      if (error) {
        console.error("[sessions/upsert] insert error:", error);
        res.status(400).json({ error: error.message });
        return;
      }
      console.log(`[${ts}] session created id=${data?.id}`);
      res.status(201).json({ ok: true, id: data?.id });
    }
  } catch (e) {
    console.error(`[${ts}] [sessions/upsert] error:`, e);
    res.status(500).json({ error: e?.message || "Server error" });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});
