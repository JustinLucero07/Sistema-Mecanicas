# Demo de 3 minutos

Para mostrarle MecánicaOS a un dueño de taller. La historia: María Fernanda vuelve
con su Toyota Prado. Hace tres meses solo hizo el cambio de aceite y dejó los frenos
para después. Hoy el sistema lo recuerda solo, y ella aprueba desde su celular.

## Antes de empezar (1 minuto)

1. Levanta la API y la web (ver README).
2. Prepara los datos:

   ```bash
   cd backend
   .venv/bin/python demo.py
   ```

   Se puede correr las veces que quieras: cada vez archiva la demo anterior y arma
   una nueva. Deja:
   - la clienta **María Fernanda Andrade** con su **Toyota Prado PDM-2468**;
   - una visita de hace 3 meses ya entregada y calificada con 5 estrellas, en la que
     rechazó frenos y alineación (**$103 pendientes**);
   - la foto del auto para escanear: `docs/demo/auto-PDM-2468.jpg`.
3. Ten abierta la web con `admin@taller.com` y, en otra pestaña o en tu celular,
   WhatsApp Web para mostrar el mensaje.

> **Para abrir el enlace del cliente en un celular de verdad**, el celular tiene que
> llegar a tu computadora: compila la web con
> `NEXT_PUBLIC_API_URL=http://<ip-de-tu-pc>:8010`, pon `WEB_URL=http://<ip-de-tu-pc>:3000`
> en `backend/.env` y levanta la API con `--host 0.0.0.0`. Si no, ábrelo en la
> computadora con la ventana angosta (modo celular del navegador, F12).

## El guion

**1. "Llega un auto" (30 s)**
Botón **Escanear placa** → sube `auto-PDM-2468.jpg` (o toma la foto con el celular).
La placa se lee sola. → **Abrir historial**: aparece la ficha de María con su visita
anterior y el puntaje de salud del vehículo.

> Qué decir: *"No se escribe nada. Con la foto ya sé quién es y qué le hicimos."*

**2. "Se abre la orden" (30 s)**
**Nueva orden** → motivo "Ruido al frenar", kilometraje 84.300 → Guardar.
Arriba sale el aviso amarillo: **"María dejó $103 pendientes de la visita anterior"**.

> Qué decir: *"Esto es plata que el taller normalmente pierde. El sistema se acuerda
> por usted."*

**3. "Se ofrece de nuevo" (30 s)**
Clic en **Ofrecer** → **Agregar** en cada trabajo pendiente. Opcional: el paquete
**Cambio de aceite completo** de un toque. Puedes hacer la **Inspección** con el
semáforo (frenos en rojo, con foto).

**4. "Se envía al cliente" (15 s)**
**Enviar presupuesto para aprobar** → se abre WhatsApp con el mensaje listo y el enlace.

**5. "El cliente decide en su celular" (45 s)** — el momento que más impresiona
Abre el enlace en el celular: su placa, la etapa en vivo, la salud del auto, cada
trabajo con su precio. Quita uno (por ejemplo la alineación) y toca **Aprobar**:
cae confeti. Vuelve a la web: la notificación ya llegó y la orden pasó sola a
**En reparación**.

> Qué decir: *"Sin llamadas, sin 'déjeme pensarlo'. Y lo que no aprobó hoy vuelve
> a aparecer en la próxima visita."*

**6. Cierre (30 s)**
- **Recordatorios → Trabajos pendientes**: todo el dinero por recuperar del taller.
- **Modo TV** (ícono de pantalla arriba): el tablero del taller y el ranking de mecánicos.
- En el enlace del cliente: **pagar por transferencia** y subir el comprobante.

## Si algo falla en vivo

- **La foto no se lee:** escribe `PDM-2468` en el mismo cuadro y toca **Buscar**.
- **No aparece el aviso amarillo:** vuelve a correr `demo.py`, que deja la visita
  anterior otra vez lista.
- **Para repetir la demo con otra persona:** corre `demo.py` de nuevo.

La foto del auto sale del dataset público
[keremberke/license-plate-object-detection](https://huggingface.co/datasets/keremberke/license-plate-object-detection)
(CC BY 4.0), con una placa ecuatoriana dibujada encima.
