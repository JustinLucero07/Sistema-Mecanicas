# MecánicaOS — Estado actual, pendientes y hoja de ruta

> **Actualización (16 de diciembre de 2026):** se implementaron las fases 1.5 a 4 descritas abajo, salvo lo listado en "Sigue pendiente". El detalle de lo construido está en el README.

## Sigue pendiente

Actualizado el 18 de diciembre de 2026.

| Pendiente | Estado |
| --- | --- |
| Facturación electrónica SRI | En espera del certificado de firma electrónica (.p12) del taller para firmar (XAdES-BES) y probar en el ambiente de pruebas del SRI. |
| Avisos con la app cerrada | Ya hay avisos en la barra del teléfono mientras la app está abierta o en segundo plano. Con la app cerrada del todo hace falta Firebase Cloud Messaging (proyecto de Firebase y certificado APNs de Apple). |
| WhatsApp automático | Implementado con la API oficial de WhatsApp Business. Para activarlo falta la cuenta de Meta verificada, el token y la plantilla aprobada (`deploy/.env.example`). |
| Fotos reales de placas ecuatorianas | El detector está entrenado con 6 176 fotos públicas de placas (cualquier país). Sumar 200-500 fotos reales de placas de Ecuador, etiquetadas en Roboflow, lo afinaría más: el proceso está en el README. |

Resuelto en esta ronda: selector de sucursal en la web, dictado por voz en la app, avisos del sistema en el teléfono, envío automático por WhatsApp (opcional), detector de placas entrenado y lectura adaptada al formato ecuatoriano.


Análisis del código al 16 de diciembre de 2026. El README solo describe la **Fase 1 (MVP)**; el resto de fases se dedujo del modelo de datos, que ya tiene tablas para funciones que aún no tienen pantalla.

---

## 1. Qué está hecho

| Módulo | API | Web | Móvil |
| --- | :-: | :-: | :-: |
| Login, roles, bloqueo por intentos, cambio de contraseña, términos LOPDP | ✅ | ✅ | ✅ |
| Clientes (crear, editar, exportar, anonimizar) | ✅ | ✅ | ✅ (crear y listar) |
| Vehículos y búsqueda por placa | ✅ | ✅ | ✅ |
| Línea de tiempo del vehículo | ✅ | ✅ | ✅ |
| Lectura de placa por foto (YOLO + OCR) | ⚠️ responde 503: falta el modelo entrenado | ✅ | ✅ |
| Órdenes de trabajo: estados, mano de obra, repuestos, saldo | ✅ | ✅ | ✅ |
| Recepción: combustible, accesorios, notas de daños | ✅ | ✅ | ✅ |
| Fotos de la orden | ✅ | ✅ | ✅ |
| Inventario: repuestos, movimientos, descuento automático de stock | ✅ | ✅ | — |
| Caja diaria, ingresos, egresos | ✅ | ✅ | — |
| Dashboard financiero (12 meses, categorías, bajo stock) | ✅ | ✅ | — |
| Equipo (usuarios) y bitácora de actividad | ✅ | ✅ | — |
| Tema claro/oscuro, PWA instalable | — | ✅ | ✅ |
| Respaldos, despliegue con Caddy, CI con pruebas y `pip-audit` | ✅ | | |

La base es sólida: aislamiento por taller en cada escritura, auditoría, tokens de diseño compartidos entre web y móvil, y una identidad visual propia (Barlow, la placa ecuatoriana como componente).

---

## 2. Qué falta

### 2.1 Pendientes de la Fase 1 (prometidos en el README)

| Pendiente | Situación |
| --- | --- |
| **Firma digital del cliente** | Campo `firma_cliente_url` en orden y checklist; no hay pantalla. |
| **Croquis de daños 360°** | Campo `danos_graficos_json` (coordenadas x, y, vista); hoy los daños son solo texto. |
| **Modelo YOLO de placas** | Sin entrenar; la lectura por foto devuelve 503. |
| **Cuentas por cobrar y por pagar** | API completa; la web solo muestra el total en el dashboard, no hay pantalla para verlas ni registrar abonos. |
| **Proveedores** | API completa; la web no permite crearlos ni listarlos. |
| **Inspección multipunto** | `POST /ordenes/{id}/inspeccion` existe; ninguna app la usa. |
| **Reportes por mecánico y por cliente** | Endpoints listos (incluyen comisiones pendientes); sin pantalla. |
| **Imprimir / PDF** | No hay orden de trabajo, proforma ni recibo imprimible. |

### 2.2 Funciones con tabla en la base pero sin API ni pantalla

| Función | Tablas o enums existentes |
| --- | --- |
| **Agenda de citas** | `citas` (cliente, vehículo, bahía, mecánico, horario, estado) |
| **Bahías / puestos del taller** | `bahias` (estado, vehículo actual) |
| **Cotizaciones con aprobación** | enum `EstadoCotizacion`: borrador → enviada → vista → aprobada/rechazada |
| **Comisiones de mecánicos** | `comisiones` (se calculan en reportes, no se pueden liquidar) |
| **Documentos del vehículo** | `documentos_vehiculo` (matrícula, seguro, facturas) |
| **Portal del cliente** | rol `CLIENTE` y `usuarios.cliente_id` |
| **Multi-sucursal** | `sucursales` en casi todas las tablas; no hay selector de sucursal ni filtro. |

### 2.3 Brechas para vender el producto

- **Facturación electrónica SRI**: en Ecuador un taller no puede cobrar formalmente sin ella. Es la función que más decide una venta.
- **Panel de superadministrador**: dar de alta talleres hoy es un script por consola (`crear_taller.py`). Falta gestión de talleres, planes y suspensión.
- **Notificaciones**: no hay WhatsApp, correo ni push, aunque el cliente ya guarda su consentimiento (`acepta_comunicaciones`).
- **Modo sin conexión en móvil**: el patio del taller suele tener mala señal.
- **Pruebas en web y móvil**: casi todas las pruebas son del backend.

---

## 3. Mejoras de diseño — Web

El sistema visual actual es correcto y sobrio. Lo que le falta es **ritmo, profundidad y momentos memorables**. Propuestas en orden de impacto:

1. **Tablero del taller arrastrable (kanban real).** Hoy las columnas son de solo lectura. Arrastrar una tarjeta de "En reparación" a "Control de calidad" cambia el estado. Tarjetas con barra de color según días en taller (verde < 2, ámbar 2–4, rojo > 4) y avatar del mecánico.
2. **Modo TV para la pared del taller.** Ruta `/tablero` a pantalla completa, letra grande, se actualiza sola cada 30 s, sin menú. Muy vistoso en una demo y útil en el taller real.
3. **Paleta de comandos (Ctrl K).** Hoy Ctrl K solo enfoca el buscador. Convertirlo en una paleta: buscar placas, clientes y órdenes a la vez, y acciones ("Nueva orden", "Abrir caja", "Registrar egreso") con teclado.
4. **Detalle de orden como flujo, no como formulario.** Un indicador de etapas arriba (Recepción → Diagnóstico → Aprobación → Reparación → Calidad → Entrega) con la etapa actual resaltada y el botón principal siempre siendo "pasar a la siguiente etapa".
5. **Croquis del vehículo.** Silueta SVG del auto en 4 vistas donde se marcan rayones, golpes y abolladuras con un toque. Usa el campo `danos_graficos_json` que ya existe. Se imprime en la orden y protege al taller ante reclamos.
6. **Login con presencia de marca.** Pantalla dividida: formulario a un lado, al otro una composición con la placa gigante, el nombre del taller y una frase. Es lo primero que ve un cliente potencial.
7. **Avisos (toasts) y confirmaciones.** No hay ningún sistema de avisos; guardar algo no da señal clara. Agregar avisos breves con opción "Deshacer" en acciones reversibles.
8. **Microanimaciones con propósito.** Contadores del dashboard que suben al cargar, tarjetas que se deslizan al cambiar de columna, la placa que "se estampa" al encontrar un vehículo. Siempre respetando `prefers-reduced-motion` (ya está en el CSS).
9. **Documentos imprimibles con la marca del taller.** Orden de trabajo, proforma y recibo con logo (`logo_url` ya existe), QR al seguimiento en línea y firma del cliente.
10. **Dashboard más accionable.** Agregar "Necesitan tu atención": órdenes esperando aprobación hace más de 24 h, autos listos sin avisar al cliente, cuentas vencidas, caja sin abrir.

## 4. Mejoras de diseño — App móvil

La app hoy tiene 3 pestañas y es principalmente de consulta. Para el mecánico de patio debe ser **una herramienta de trabajo con las manos sucias**:

1. **Tarjeta de trabajo activo fija arriba**: el auto en que estoy, cronómetro corriendo y botones grandes "Pausar" / "Terminé". El tiempo real por trabajo alimenta la productividad y las comisiones.
2. **Cambiar estado deslizando** la tarjeta (deslizar a la derecha = siguiente etapa), con vibración háptica de confirmación.
3. **Fotos guiadas en la recepción**: la cámara pide en orden frente, atrás, laterales, tablero (kilometraje y combustible) con una silueta de guía en pantalla. Se suben en segundo plano.
4. **Dictado por voz** para diagnóstico y trabajos realizados (el mecánico no quiere teclear con guantes).
5. **Inspección con semáforo**: lista de sistemas (frenos, suspensión, luces, llantas…) que se marca verde/ámbar/rojo con un toque y foto opcional. Usa los estados que ya existen (`bueno`, `revisar`, `deficiente`, `requiere_reparacion`).
6. **Firma del cliente en pantalla** al recibir y al entregar el vehículo.
7. **Escáner de código de barras** para sacar repuestos del inventario a la orden.
8. **Modo sin conexión** con cola de envíos: se trabaja igual y se sincroniza al volver la señal, con un indicador discreto de "3 cambios pendientes".
9. **Notificaciones push**: "Te asignaron el Corolla ABC-1234", "Llegó el repuesto que esperabas".
10. **Pulido visual**: transiciones compartidas (la placa vuela de la lista al detalle con `Hero`), botones mínimo 56 px, tema oscuro de alto contraste para el taller, pantalla de carga con la placa animada.

---

## 5. Ideas innovadoras (las que más llaman la atención en una demo)

1. **Seguimiento en vivo para el cliente, como un pedido de delivery.** Un enlace sin contraseña (`app.tudominio.com/s/abc123`) que se envía por WhatsApp: muestra la etapa actual, fotos del avance y el saldo. Ningún taller pequeño de la región tiene esto.
2. **Aprobación del presupuesto con un toque.** El cliente recibe por WhatsApp el enlace con cada trabajo, su precio y las fotos del problema (inspección en semáforo), y aprueba o rechaza ítem por ítem. La orden pasa sola de "Esperando aprobación" a "En reparación". Usa el flujo `EstadoCotizacion` que ya está modelado.
3. **Recordatorios de mantenimiento automáticos.** Con `proximo_mantenimiento_km` y la fecha del último servicio, el sistema estima cuándo le toca al cliente y le escribe ("Su Corolla ya debe estar cerca de los 50 000 km"). Trae clientes de vuelta sin esfuerzo.
4. **Asistente con IA para el mecánico.** Escribe o dicta los síntomas y recibe causas probables, ordenadas, considerando el historial de ese vehículo y de otros del mismo modelo atendidos en el taller. Además: redacta el diagnóstico en lenguaje claro para el cliente y arma el presupuesto sugerido con repuestos del inventario.
5. **Calcomanía QR en el parabrisas.** Al entregar el auto se imprime un sticker con QR: el cliente lo escanea y ve el historial y la próxima revisión; el taller lo escanea y abre la ficha al instante.
6. **Encuesta y reseña tras la entrega.** Mensaje automático con calificación de 1 a 5; si da 5, se le invita a dejar reseña en Google Maps del taller.
7. **Predicción de inventario.** Según el consumo de los últimos meses, avisar "Te quedarás sin filtros de aceite en 9 días" y sugerir la orden de compra al proveedor.
8. **Rentabilidad real por orden.** Ya se guarda `costo_unitario` de cada repuesto: mostrar margen por orden, por tipo de trabajo y por mecánico.

---

## 6. Orden recomendado

| Fase | Contenido | Por qué en este orden |
| --- | --- | --- |
| **1.5 — Cerrar el MVP** | Pantallas de cuentas por cobrar/pagar y proveedores, inspección en semáforo, firma digital, croquis de daños, PDF de orden y proforma, avisos (toasts) | Todo tiene la API lista; es trabajo de pantallas y completa lo prometido. |
| **2 — Lo que hace vender** | Seguimiento en vivo + aprobación por WhatsApp, kanban arrastrable, modo TV, rediseño del login, paleta de comandos | Es lo que impresiona en una demostración y diferencia el producto. |
| **3 — Operación diaria** | Agenda de citas y bahías, cronómetro del mecánico, comisiones, recordatorios de mantenimiento, notificaciones push, modo sin conexión | Aprovecha tablas ya creadas; retiene a los talleres que ya pagan. |
| **4 — Escalar el negocio** | Facturación electrónica SRI, panel de superadministrador y planes, multi-sucursal en la interfaz, asistente con IA, predicción de inventario | Requisito para vender a talleres formales y medianos. |
