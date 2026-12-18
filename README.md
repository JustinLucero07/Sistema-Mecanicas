# MecánicaOS — Sistema Integral de Gestión para Talleres Mecánicos (SaaS)

Plataforma SaaS profesional, moderna y escalable para la gestión operativa y financiera de talleres mecánicos y centros de servicio automotriz.

---

## 🚀 Características Principales (Fase 1 MVP)

- **Arquitectura SaaS Multi-Tenant Nativa**: Aislamiento estricto de datos por organización (`organization_id`) y soporte para múltiples sucursales (`sucursales`).
- **Ficha Clínica del Vehículo & Línea de Tiempo (Timeline)**: Registro inmutable de intervenciones mecánicas, kilometraje, diagnósticos, repuestos reemplazados, mecánicos asignados y costos.
- **Identificación por placa**: la app envía la foto al servidor, que detecta la placa (YOLO11s entrenado, `backend/models/placas-ecuador.pt`) y la lee (EasyOCR + reglas del formato ecuatoriano: franja "ECUADOR", provincia, corrección O/0, I/1…). La placa leída siempre se muestra para confirmarla o corregirla. Requiere la imagen `Dockerfile.ml`; ver "Reconocimiento de placas" abajo.
- **Órdenes de Trabajo (Workflow)**: Estados de reparación (Recepción, Diagnóstico, Esperando aprobación, Esperando repuestos, En reparación, Control de calidad, Listo para entregar, Entregado, Cancelado), desglose de mano de obra y repuestos, control de saldos, firma del cliente en pantalla al recibir y al entregar, y orden, proforma y calcomanía QR imprimibles.
- **Recepción 360° & Checklist Visual**: Nivel de combustible, accesorios, croquis de la carrocería donde se marcan rayones, golpes y abolladuras con un toque, e inspección multipunto en semáforo.
- **Inventario y Kardex Automatizado**: Repuestos con SKU, código de barras, stock mínimo, precio y deducción automática de existencias al utilizarse en órdenes de trabajo.
- **Finanzas y Caja Diaria**: Ingresos, abonos parciales, egresos por categorías, cuadre de caja diaria y balances de rentabilidad mensual.

### Fase 2: lo que se ve en una demostración

- **Seguimiento en vivo para el cliente** (`/s/<token>`): enlace sin contraseña que se envía por WhatsApp, con la etapa actual, fotos, inspección y saldo. Se actualiza solo.
- **Aprobación del presupuesto con un toque**: el cliente aprueba o quita cada ítem desde su celular; lo rechazado no se cobra y el repuesto vuelve a bodega. La orden pasa sola a "En reparación".
- **Calificación** de 1 a 5 al entregar, con invitación a reseñar en Google Maps.
- **Tablero arrastrable** (cambiar estado arrastrando la tarjeta, con "Deshacer"), **modo TV** (`/tv`) para la pantalla del taller y **paleta de comandos** (Ctrl K).
- **Panel "Necesitan tu atención"**: aprobaciones demoradas, autos listos sin avisar, caja sin abrir, cobros vencidos, calificaciones bajas.
- **Notificaciones internas** (campana en web y móvil).

### Fase 3: operación diaria

- **Agenda de citas y puestos de trabajo (bahías)**, con recordatorio por WhatsApp y "llegó: abrir orden".
- **Cronómetro por orden**: tiempo real trabajado por mecánico, alimenta productividad y rentabilidad.
- **Comisiones** calculadas solas al entregar (porcentaje configurable sobre mano de obra) y liquidación en un clic.
- **Recordatorios de mantenimiento**: estima el kilometraje de hoy con el ritmo de uso del vehículo y prepara el mensaje.
- **Cuentas por cobrar y por pagar** con abonos y recordatorio de cobro.
- **Documentos del vehículo** (matrícula, seguro, facturas en PDF o foto).

### Fase 4: escalar el negocio

- **Reportes**: margen real por orden, ganancia por hora, productividad del equipo, satisfacción y mejores clientes.
- **Predicción de inventario**: cuántos días dura cada repuesto y pedido sugerido por proveedor, enviable por WhatsApp.
- **Asistente de diagnóstico con IA** (opcional, `ANTHROPIC_API_KEY`): causas probables, cómo verificarlas, preguntas al cliente y presupuesto sugerido con el inventario.
- **Configuración del taller** (logo, IVA, comisión, pie de documentos) y **sucursales**.
- **Panel de plataforma** (`/plataforma`, solo superadmin): alta, plan y suspensión de talleres sin consola.

- **Apps Web y Móvil**:
  - **Web PWA (Next.js 16 + React 19 + Tailwind CSS)**: Dashboard administrativo para dueños, gerentes y recepción.
  - **Móvil (Flutter 3.44 + Dart 3.12)**: App para mecánicos de patio con diseño de vidrio translúcido (barra de pestañas flotante, títulos grandes, vibración háptica), trabajo activo con cronómetro, deslizar para avanzar de estado, fotos de recepción guiadas, firma en pantalla, escáner de códigos de barras de repuestos y modo sin conexión (lee lo último guardado y envía los cambios al volver la señal).

---

## 🔒 Seguridad y datos personales

- Contraseñas con bcrypt; política mínima (10 caracteres, letras y números); bloqueo temporal tras 5 intentos fallidos.
- Cambiar la contraseña o desactivar a un usuario cierra todas sus sesiones.
- Aislamiento entre talleres verificado en **cada escritura** de la base de datos, no solo en cada endpoint.
- Bitácora de auditoría automática (pantalla **Actividad**): quién creó, cambió o eliminó cada dato, cuándo y desde qué IP.
- Fotos en almacenamiento privado con enlaces firmados que vencen; se validan y se les quita la ubicación GPS.
- Términos y política de privacidad (LOPDP Ecuador) con aceptación obligatoria y versionada; exportación y anonimización de datos de clientes.
- La API no arranca en producción con claves de ejemplo.

Guía completa de despliegue, respaldos y lista antes de vender: [docs/PRODUCCION.md](docs/PRODUCCION.md).

---

## 📂 Estructura del Proyecto

```
Sistema-Mecanicas/
├── backend/            # API REST Modular (FastAPI + SQLAlchemy 2.0 + Alembic)
│   ├── alembic/        # Migraciones de base de datos PostgreSQL
│   ├── app/
│   │   ├── core/       # Seguridad JWT multi-tenant, dependencias y RBAC
│   │   ├── models/     # 16 entidades de base de datos multi-tenant
│   │   ├── routers/    # Endpoints v1 (auth, clientes, vehiculos, ordenes, inventario, financiero, reportes)
│   │   ├── schemas/    # Schemas de validación Pydantic v2
│   │   └── services/   # Lógica desacoplada (almacenamiento S3/MinIO, visión OCR)
│   ├── tests/          # Suite de pruebas automatizadas con pytest
│   └── seed.py         # Inicializador de tenant, roles, sucursales y demo
├── web/                # Aplicación Web Administrativa (Next.js 16 PWA)
│   └── src/
│       ├── app/        # App Router (Dashboard, Clientes, Vehículos, Timeline, Finanzas)
│       └── lib/        # API Client, Auth Context, Types
├── mobile/             # Aplicación Móvil para Mecánicos (Flutter)
│   └── lib/            # Escaneo de placa, Ficha de vehículo, Mis Trabajos
└── docker-compose.yml  # Servicios de base de datos (PostgreSQL 16) y almacenamiento S3 (MinIO)
```

---

## 🛠️ Puesta en Marcha Local

### 1. Iniciar Infraestructura (PostgreSQL + MinIO)

```bash
docker compose up -d db minio
```
- PostgreSQL corre en el puerto `5435` (mapeado a `5432` interno).
- MinIO corre en `http://localhost:9000` (Consola: `http://localhost:9001`, usuario `mecanica` / `mecanica123`).

### 2. Backend (FastAPI)

```bash
cd backend
# Requiere Python 3.12 (con 3.14 no compilan las dependencias).
# Si el sistema no lo trae: uv venv --python 3.12 .venv
python3.12 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt

# Ejecutar migraciones de base de datos
.venv/bin/alembic upgrade head

# Poblar con organización, sucursal, repuestos y vehículo de prueba
.venv/bin/python seed.py

# Ejecutar servidor de desarrollo
.venv/bin/uvicorn app.main:app --reload --port 8010
```

#### Ejecutar Pruebas Automatizadas
```bash
cd backend
.venv/bin/pytest -q          # API, seguridad y esquema de base de datos
```

### 3. Frontend Web (Next.js)

```bash
cd web
npm install
npm run dev   # Disponible en http://localhost:3000
```

### 4. App Móvil (Flutter)

```bash
cd mobile
flutter pub get
flutter run --dart-define=API_URL=http://10.0.2.2:8010   # Emulador Android
# O en dispositivo físico: --dart-define=API_URL=http://TU_IP_LOCAL:8010
```

---

### 5. Reconocimiento de placas (opcional)

El detector ya viene entrenado en `backend/models/placas-ecuador.pt`. Para volver a entrenarlo (por ejemplo, sumando fotos propias de placas ecuatorianas):

```bash
cd backend
uv venv --python 3.12 .venv-ml && uv pip install --python .venv-ml/bin/python -r requirements-ml.txt
.venv-ml/bin/python ml/preparar_datos.py      # baja el dataset público (CC BY 4.0) y suma ml/datos/extra/*
.venv-ml/bin/python ml/entrenar_placas.py     # ~1 h con GPU NVIDIA de 8 GB
.venv-ml/bin/python ml/evaluar_lectura.py     # mide la lectura en placas ecuatorianas sintéticas
```

Para sumar fotos reales: etiquétalas en Roboflow (una clase, "placa"), exporta en formato **YOLOv8** dentro de `backend/ml/datos/extra/<nombre>/` y repite los tres pasos.

Fuente de datos: *License Plate Object Detection* (Roboflow / Augmented Startups), publicado en Hugging Face por keremberke, licencia CC BY 4.0.

### Problemas comunes

- **`flutter run -d linux` falla con "non-existent path /usr/include/webp"**: es una caché vieja de CMake. Bórrala con `rm -rf mobile/build/linux` y vuelve a correr.
- **El login no funciona**: revisa que la API corra en el puerto **8010** (otro proyecto puede ocupar el 8001) y que `web/.env.local` diga `NEXT_PUBLIC_API_URL=http://localhost:8010`.

## 🔑 Credenciales de Prueba (solo desarrollo)

| Rol | Correo | Contraseña | Organización |
| :--- | :--- | :--- | :--- |
| **Administrador / Dueño** | `admin@taller.com` | `admin123` | Taller Mecánico Central |
| **Mecánico Jefe** | `carlos@taller.com` | `mecanico123` | Taller Mecánico Central |
| **Cajera / Recepción** | `caja@taller.com` | `caja123` | Taller Mecánico Central |

- **Vehículo de Prueba para Escaneo**: Placa **`ABC-1234`** (Toyota Corolla 2018 gris, con orden en reparación y checklist registrado).
