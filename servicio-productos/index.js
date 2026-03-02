const express = require("express");

const app = express();
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT || 3002);
const SERVICE_NAME = process.env.SERVICE_NAME || "servicio-productos";

// logging básico
app.use((req, res, next) => {
  const rid = req.header("x-request-id") || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  res.setHeader("x-request-id", rid);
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

// “DB” en memoria
let productos = [
  { id: 1, nombre: "Laptop Gamer", categoria: "computo", precio: 4500000 },
  { id: 2, nombre: "Teléfono Inteligente", categoria: "movil", precio: 2200000 }
];

// health
app.get("/health", (req, res) => {
  res.json({ ok: true, service: SERVICE_NAME, uptime: process.uptime() });
});

// listar con filtros
app.get("/productos", (req, res) => {
  const categoria = String(req.query.categoria || "").trim().toLowerCase();
  const maxPrecio = req.query.maxPrecio ? Number(req.query.maxPrecio) : null;

  let out = productos;
  if (categoria) out = out.filter(p => p.categoria === categoria);
  if (Number.isFinite(maxPrecio)) out = out.filter(p => p.precio <= maxPrecio);

  res.json(out);
});

// crear producto
app.post("/productos", (req, res) => {
  const { nombre, categoria, precio } = req.body || {};

  if (!nombre || typeof nombre !== "string" || nombre.trim().length < 3) {
    return res.status(400).json({ error: "nombre inválido (mín 3 caracteres)" });
  }
  const cat = String(categoria || "").trim().toLowerCase();
  if (!cat) return res.status(400).json({ error: "categoria requerida" });

  const pr = Number(precio);
  if (!Number.isFinite(pr) || pr <= 0) return res.status(400).json({ error: "precio inválido" });

  const id = productos.length ? Math.max(...productos.map(p => p.id)) + 1 : 1;
  const nuevo = { id, nombre: nombre.trim(), categoria: cat, precio: pr };
  productos.push(nuevo);

  res.status(201).json(nuevo);
});

app.listen(PORT, () => {
  console.log(`${SERVICE_NAME} ejecutándose en puerto ${PORT}`);
});