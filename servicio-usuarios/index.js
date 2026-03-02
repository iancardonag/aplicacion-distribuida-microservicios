const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json({ limit: "1mb" }));

// --- Config por entorno (12-factor) ---
const PORT = Number(process.env.PORT || 3001);
const SERVICE_NAME = process.env.SERVICE_NAME || "servicio-usuarios";
const PRODUCTOS_URL = process.env.PRODUCTOS_URL || "http://servicio-productos:3002";

// --- Utilidades: request-id + logging básico ---
app.use((req, res, next) => {
  const rid = req.header("x-request-id") || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  res.setHeader("x-request-id", rid);
  req.rid = rid;
  const start = Date.now();
  res.on("finish", () => {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        service: SERVICE_NAME,
        rid,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        ms: Date.now() - start
      })
    );
  });
  next();
});

// --- “DB” en memoria (para demo) ---
let users = [
  { id: 1, nombre: "Juan Pérez", email: "juan.perez@example.com" },
  { id: 2, nombre: "Ana Gómez", email: "ana.gomez@example.com" }
];

// --- Healthcheck para Docker/Compose ---
app.get("/health", (req, res) => {
  res.json({ ok: true, service: SERVICE_NAME, uptime: process.uptime() });
});

// --- Listar usuarios (con filtros opcionales) ---
app.get("/usuarios", (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  const out = q
    ? users.filter(u => u.nombre.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    : users;
  res.json(out);
});

// --- Crear usuario (validación simple) ---
app.post("/usuarios", (req, res, next) => {
  try {
    const { nombre, email } = req.body || {};
    if (!nombre || typeof nombre !== "string" || nombre.trim().length < 3) {
      return res.status(400).json({ error: "nombre inválido (mín 3 caracteres)" });
    }
    const emailNorm = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
      return res.status(400).json({ error: "email inválido" });
    }
    if (users.some(u => u.email === emailNorm)) {
      return res.status(409).json({ error: "email ya existe" });
    }

    const id = users.length ? Math.max(...users.map(u => u.id)) + 1 : 1;
    const user = { id, nombre: nombre.trim(), email: emailNorm };
    users.push(user);
    res.status(201).json(user);
  } catch (e) {
    next(e);
  }
});

// --- Microservicio real: agregación (usuario + productos) ---
// Ej: GET /usuarios/1/productos  => llama al servicio-productos y retorna ambos
app.get("/usuarios/:id/productos", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: "id inválido" });

    const user = users.find(u => u.id === id);
    if (!user) return res.status(404).json({ error: "usuario no existe" });

    const resp = await axios.get(`${PRODUCTOS_URL}/productos`, {
      headers: { "x-request-id": req.rid },
      timeout: 2500
    });

    res.json({
      usuario: user,
      productos: resp.data
    });
  } catch (e) {
    // si falla el otro microservicio, devolvemos un 502 bien explicado
    if (e.code === "ECONNABORTED") return res.status(504).json({ error: "timeout consultando productos" });
    if (e.response) return res.status(502).json({ error: "error desde servicio-productos", detalle: e.response.data });
    return res.status(502).json({ error: "no se pudo conectar a servicio-productos" });
  }
});

// --- Handler de errores global ---
app.use((err, req, res, next) => {
  console.error("ERROR", req.rid, err);
  res.status(500).json({ error: "error interno", rid: req.rid });
});

app.listen(PORT, () => {
  console.log(`${SERVICE_NAME} ejecutándose en puerto ${PORT}`);
});