# Saldo

App web simple (instalable en iPhone desde Safari → Compartir → Agregar a inicio) para anotar gastos por categoría, lo que debés y quién te debe. Cada persona tiene su propia cuenta con usuario y contraseña.

- Frontend: HTML/CSS/JS sin build (`index.html`, `app.js`, `styles.css`), servido por GitHub Pages.
- Datos y cuentas: Supabase (proyecto `saldo`). Esquema en `supabase/schema.sql`; cada usuario solo ve sus datos (RLS).
- Moneda: pesos argentinos (ARS).
