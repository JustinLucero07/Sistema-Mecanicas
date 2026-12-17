import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';
import '../glass.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_service.dart';
import '../theme.dart';
import '../utils/format.dart';
import '../widgets.dart';
import 'escaner_codigo_screen.dart';
import 'firma_sheet.dart';
import 'vehiculo_detalle_screen.dart';

const _sistemas = [
  'Frenos',
  'Suspensión',
  'Dirección',
  'Llantas',
  'Luces',
  'Batería',
  'Aceite y filtros',
  'Refrigerante',
  'Correas y mangueras',
  'Escape',
];
const _ciclo = ['bueno', 'revisar', 'requiere_reparacion'];

/// Fotos de recepción en orden, con una indicación para cada toma.
const _fotosGuiadas = [
  ('frente', 'Frente', 'Toma el frente completo, con la placa visible.'),
  (
    'lateral_izquierdo',
    'Lado izquierdo',
    'Desde la esquina delantera, que se vea todo el costado.',
  ),
  ('parte_trasera', 'Atrás', 'La parte trasera completa, con la placa.'),
  (
    'lateral_derecho',
    'Lado derecho',
    'Desde la esquina trasera, todo el costado.',
  ),
  ('interior', 'Tablero', 'El tablero encendido: kilometraje y combustible.'),
];

/// Orden de trabajo para el mecánico.
class OrdenDetalleScreen extends StatefulWidget {
  final int ordenId;
  const OrdenDetalleScreen({super.key, required this.ordenId});

  @override
  State<OrdenDetalleScreen> createState() => _OrdenDetalleScreenState();
}

class _OrdenDetalleScreenState extends State<OrdenDetalleScreen> {
  final _diagnosticoCtrl = TextEditingController();
  final _trabajoCtrl = TextEditingController();
  OrdenTrabajo? _orden;
  String? _error;
  bool _ocupado = false;
  Timer? _reloj;

  @override
  void initState() {
    super.initState();
    _ejecutar(
      () => apiClient.get('/api/ordenes/${widget.ordenId}'),
      cargaInicial: true,
    );
    _reloj = Timer.periodic(const Duration(seconds: 1), (_) {
      if (_orden?.cronometroActivo == true && mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _reloj?.cancel();
    _diagnosticoCtrl.dispose();
    _trabajoCtrl.dispose();
    super.dispose();
  }

  Future<void> _recargar() =>
      _ejecutar(() => apiClient.get('/api/ordenes/${widget.ordenId}'));

  /// Corre una acción que devuelve la orden actualizada y refresca la pantalla.
  Future<void> _ejecutar(
    Future<dynamic> Function() accion, {
    String? listo,
    bool cargaInicial = false,
    String? deshacerEstado,
  }) async {
    setState(() {
      _ocupado = true;
      _error = null;
    });
    try {
      final orden = OrdenTrabajo.fromJson(await accion());
      if (!mounted) return;
      setState(() {
        _orden = orden;
        if (cargaInicial) {
          _diagnosticoCtrl.text = orden.diagnostico ?? '';
          _trabajoCtrl.text = orden.trabajosRealizados ?? '';
        }
      });
      if (listo != null) {
        avisar(
          context,
          listo,
          accion: deshacerEstado != null ? 'Deshacer' : null,
          onAccion: deshacerEstado == null
              ? null
              : () => _patch({'estado': deshacerEstado}, 'Cambio deshecho.'),
        );
      }
    } catch (e) {
      if (!mounted) return;
      if (e is EnCola) {
        avisar(context, e.toString());
      } else {
        setState(
          () => _error = mensajeError(e, 'No se pudo guardar el cambio.'),
        );
        avisar(
          context,
          mensajeError(e, 'No se pudo guardar el cambio.'),
          error: true,
        );
      }
    } finally {
      if (mounted) setState(() => _ocupado = false);
    }
  }

  Future<void> _patch(
    Map<String, dynamic> cambios,
    String listo, {
    String? deshacerEstado,
  }) => _ejecutar(
    () => apiClient.patch('/api/ordenes/${widget.ordenId}', cambios, true),
    listo: listo,
    deshacerEstado: deshacerEstado,
  );

  Future<void> _foto(String tipo) async {
    final foto = await ImagePicker().pickImage(
      source: ImageSource.camera,
      imageQuality: 80,
      maxWidth: 1600,
    );
    if (foto == null) return;
    final bytes = await foto.readAsBytes();
    await _ejecutar(
      () => apiClient.postFoto(
        '/api/ordenes/${widget.ordenId}/fotos',
        bytes,
        campos: {'tipo': tipo},
      ),
      listo: 'Foto guardada.',
    );
  }

  /// Recorre las tomas de recepción una por una con su indicación.
  Future<void> _fotosRecepcion() async {
    for (final (i, (tipo, titulo, ayuda)) in _fotosGuiadas.indexed) {
      if (!mounted) return;
      final seguir = await mostrarHojaVidrio<bool>(
        context,
        builder: (ctx) {
          final c = ctx.c;
          return Padding(
            padding: const EdgeInsets.fromLTRB(20, 6, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    for (var j = 0; j < _fotosGuiadas.length; j++)
                      Expanded(
                        child: Container(
                          height: 5,
                          margin: const EdgeInsets.symmetric(horizontal: 2),
                          decoration: BoxDecoration(
                            color: j <= i ? c.brand : c.line,
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 18),
                Text(
                  'Foto ${i + 1} de ${_fotosGuiadas.length}',
                  style: TextStyle(
                    color: c.brandText,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(titulo, style: displayStyle(ctx, size: 32)),
                const SizedBox(height: 4),
                Text(ayuda, style: TextStyle(color: c.ink2, fontSize: 16)),
                const SizedBox(height: 20),
                FilledButton.icon(
                  onPressed: () => Navigator.pop(ctx, true),
                  icon: const Icon(Icons.photo_camera_rounded),
                  label: const Text('Tomar foto'),
                ),
                TextButton(
                  onPressed: () => Navigator.pop(ctx, false),
                  child: const Text('Terminar aquí'),
                ),
              ],
            ),
          );
        },
      );
      if (seguir != true || !mounted) break;
      await _foto(tipo);
    }
  }

  Future<void> _agregarTrabajo() async {
    final descCtrl = TextEditingController();
    final precioCtrl = TextEditingController();
    final linea = await mostrarHojaVidrio<Map<String, dynamic>>(
      context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Agregar mano de obra', style: displayStyle(ctx, size: 26)),
            const SizedBox(height: 14),
            TextField(
              controller: descCtrl,
              autofocus: true,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Trabajo realizado'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: precioCtrl,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: const InputDecoration(
                labelText: 'Precio',
                prefixText: '\$ ',
              ),
            ),
            const SizedBox(height: 18),
            FilledButton(
              onPressed: () {
                final precio = double.tryParse(
                  precioCtrl.text.replaceAll(',', '.'),
                );
                if (descCtrl.text.trim().isEmpty || precio == null) return;
                Navigator.pop(ctx, {
                  'tipo': 'mano_obra',
                  'descripcion': descCtrl.text.trim(),
                  'cantidad': 1,
                  'precio_unitario': precio,
                });
              },
              child: const Text('Agregar'),
            ),
          ],
        ),
      ),
    );
    if (linea != null) {
      await _ejecutar(
        () => apiClient.post('/api/ordenes/${widget.ordenId}/detalles', linea),
        listo: 'Trabajo agregado.',
      );
    }
  }

  /// Escanea el código de barras del repuesto y lo agrega descontándolo del inventario.
  Future<void> _escanearRepuesto() async {
    final codigo = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) => const EscanerCodigoScreen(),
        fullscreenDialog: true,
      ),
    );
    if (codigo == null || !mounted) return;
    try {
      final lista =
          await apiClient.get(
                '/api/inventario/repuestos?q=${Uri.encodeQueryComponent(codigo)}',
              )
              as List;
      if (!mounted) return;
      if (lista.isEmpty) {
        avisar(
          context,
          'No hay ningún repuesto con el código $codigo.',
          error: true,
        );
        return;
      }
      final r = lista.first as Map<String, dynamic>;
      await _ejecutar(
        () => apiClient.post('/api/ordenes/${widget.ordenId}/detalles', {
          'tipo': 'repuesto',
          'descripcion': r['nombre'],
          'cantidad': 1,
          'precio_unitario': r['precio_venta'],
          'costo_unitario': r['costo_compra'] ?? 0,
          'repuesto_id': r['id'],
        }),
        listo:
            '${r['nombre']} agregado. Quedan ${(r['stock_actual'] as num) - 1}.',
      );
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo buscar el repuesto.'),
          error: true,
        );
      }
    }
  }

  Future<void> _inspeccion() async {
    final o = _orden!;
    final previos = {for (final p in o.inspeccion) p.sistema: p.estado};
    final estados = {for (final s in _sistemas) s: previos[s] ?? 'bueno'};
    final guardar = await mostrarHojaVidrio<bool>(
      context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setHoja) {
            final c = ctx.c;
            return Padding(
              padding: const EdgeInsets.fromLTRB(18, 6, 18, 18),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Inspección', style: displayStyle(ctx, size: 28)),
                  Text(
                    'Toca cada punto para cambiar: verde → ámbar → rojo',
                    style: TextStyle(color: c.ink3),
                  ),
                  const SizedBox(height: 10),
                  Flexible(
                    child: ListView(
                      shrinkWrap: true,
                      children: [
                        for (final s in _sistemas)
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            title: Text(
                              s,
                              style: const TextStyle(
                                fontSize: 16.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            trailing: _ChipSemaforo(estado: estados[s]!),
                            onTap: () {
                              HapticFeedback.selectionClick();
                              setHoja(
                                () => estados[s] =
                                    _ciclo[(_ciclo.indexOf(estados[s]!) + 1) %
                                        _ciclo.length],
                              );
                            },
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    onPressed: () => Navigator.pop(ctx, true),
                    child: const Text('Guardar inspección'),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
    if (guardar != true) return;
    try {
      await apiClient.post('/api/ordenes/${o.id}/inspeccion', {
        'detalles': [
          for (final e in estados.entries)
            {'sistema': e.key, 'estado': e.value},
        ],
      });
      await _ejecutar(
        () => apiClient.get('/api/ordenes/${o.id}'),
        listo: 'Inspección guardada. El cliente la ve en su enlace.',
      );
    } catch (e) {
      if (mounted) {
        avisar(context, mensajeError(e, 'No se pudo guardar.'), error: true);
      }
    }
  }

  Future<void> _firmar(String tipo) async {
    final png = await mostrarHojaVidrio<Uint8List>(
      context,
      builder: (_) => FirmaPad(
        titulo: tipo == 'entrega'
            ? 'Firma al retirar'
            : 'Firma al dejar el vehículo',
        descripcion: tipo == 'entrega'
            ? 'El cliente recibe el vehículo y el trabajo a conformidad.'
            : 'El cliente confirma el estado, los accesorios y los daños.',
      ),
    );
    if (png == null) return;
    await _ejecutar(
      () => apiClient.postArchivo(
        '/api/ordenes/${widget.ordenId}/firma',
        png,
        campo: 'firma',
        nombre: 'firma.png',
        campos: {'tipo': tipo},
      ),
      listo: 'Firma guardada.',
    );
  }

  Future<void> _whatsapp(String ruta) async {
    try {
      final r = await apiClient.post('/api/ordenes/${widget.ordenId}/$ruta');
      await launchUrl(
        Uri.parse(r['whatsapp_url']),
        mode: LaunchMode.externalApplication,
      );
      _recargar();
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo preparar el mensaje.'),
          error: true,
        );
      }
    }
  }

  Future<void> _cronometro() async {
    final o = _orden!;
    HapticFeedback.mediumImpact();
    await _ejecutar(
      () => apiClient.post(
        '/api/ordenes/${o.id}/cronometro/${o.cronometroActivo ? 'pausar' : 'iniciar'}',
      ),
      listo: o.cronometroActivo
          ? 'Cronómetro en pausa.'
          : 'Cronómetro iniciado.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final orden = _orden;
    if (orden == null) {
      return Scaffold(
        appBar: AppBar(),
        body: _error != null
            ? Padding(padding: const EdgeInsets.all(16), child: Aviso(_error!))
            : const Center(child: CircularProgressIndicator()),
      );
    }

    final auth = context.watch<AuthService>();
    final siguiente = orden.cerrada ? null : siguienteEstado(orden.estado);
    final puedeTomar =
        auth.esMecanico && orden.mecanicoId == null && !orden.cerrada;
    final listo =
        orden.estado == 'listo_para_entregar' || orden.estado == 'completado';

    Widget seccion(String t, {Widget? accion}) => Padding(
      padding: const EdgeInsets.only(top: 26, bottom: 10, left: 4),
      child: Row(
        children: [
          Expanded(child: Text(t, style: displayStyle(context, size: 24))),
          ?accion,
        ],
      ),
    );

    return Scaffold(
      extendBody: true,
      bottomNavigationBar: siguiente == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                child: Vidrio(
                  radio: BorderRadius.circular(32),
                  padding: const EdgeInsets.all(6),
                  child: FilledButton.icon(
                    onPressed: _ocupado
                        ? null
                        : () => _patch(
                            {'estado': siguiente},
                            'Pasó a “${estadoOrden(siguiente).$1}”.',
                            deshacerEstado: orden.estado,
                          ),
                    icon: const Icon(Icons.arrow_forward_rounded),
                    label: Text(
                      'Pasar a ${estadoOrden(siguiente).$1.toLowerCase()}',
                    ),
                  ),
                ),
              ),
            ),
      body: RefreshIndicator(
        onRefresh: _recargar,
        edgeOffset: 100,
        child: CustomScrollView(
          physics: const BouncingScrollPhysics(
            parent: AlwaysScrollableScrollPhysics(),
          ),
          slivers: [
            TituloGrande(
              titulo: orden.numero,
              subtitulo: diasEnTaller(orden.fechaIngreso),
              atras: true,
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 130),
              sliver: SliverList.list(
                children: [
                  // Cabecera del vehículo
                  Rebote(
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute(
                        builder: (_) =>
                            VehiculoDetalleScreen(vehiculoId: orden.vehiculoId),
                      ),
                    ),
                    child: Vidrio(
                      padding: const EdgeInsets.all(16),
                      radio: BorderRadius.circular(26),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Hero(
                                tag: 'placa-${orden.vehiculoId}',
                                child: PlateBadge(
                                  orden.vehiculo?.placa ?? '—',
                                  scale: 1.1,
                                ),
                              ),
                              const Spacer(),
                              EtiquetaEstado(orden.estado),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Text(
                            orden.vehiculo?.nombre ?? 'Vehículo',
                            style: displayStyle(context, size: 28),
                          ),
                          Text(
                            '${orden.nombreCliente} · ${orden.mecanicoNombre ?? "sin mecánico"}',
                            style: TextStyle(color: c.ink3, fontSize: 14.5),
                          ),
                          const SizedBox(height: 14),
                          _BarraEtapas(estado: orden.estado),
                        ],
                      ),
                    ),
                  ),
                  if (puedeTomar) ...[
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _ocupado
                          ? null
                          : () => _patch({
                              'mecanico_id': auth.usuarioId,
                            }, 'La orden quedó a tu nombre.'),
                      icon: const Icon(Icons.pan_tool_alt_rounded),
                      label: const Text('Tomar este trabajo'),
                    ),
                  ],

                  // Cronómetro
                  if (!orden.cerrada) ...[
                    const SizedBox(height: 12),
                    Panel(
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        children: [
                          Icon(
                            Icons.timer_outlined,
                            color: orden.cronometroActivo
                                ? c.brandText
                                : c.ink3,
                            size: 28,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  orden.cronometroActivo
                                      ? 'Trabajando ahora'
                                      : 'Tiempo trabajado',
                                  style: TextStyle(
                                    color: c.ink3,
                                    fontSize: 13.5,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                                Text(
                                  formatoDuracion(orden.tiempoTrabajado),
                                  style: const TextStyle(
                                    fontFamily: kDisplayFont,
                                    fontSize: 32,
                                    fontWeight: FontWeight.w700,
                                    height: 1.1,
                                    fontFeatures: [
                                      FontFeature.tabularFigures(),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                          FilledButton.icon(
                            style: orden.cronometroActivo
                                ? FilledButton.styleFrom(
                                    backgroundColor: c.ink,
                                    foregroundColor: c.canvas,
                                  )
                                : null,
                            onPressed: _ocupado ? null : _cronometro,
                            icon: Icon(
                              orden.cronometroActivo
                                  ? Icons.pause_rounded
                                  : Icons.play_arrow_rounded,
                            ),
                            label: Text(
                              orden.cronometroActivo ? 'Pausar' : 'Iniciar',
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],

                  // Cliente por WhatsApp
                  seccion('Cliente'),
                  if (orden.cotizacionEstado != null ||
                      orden.calificacion != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          if (orden.cotizacionEstado != null)
                            Etiqueta(
                              const {
                                    'enviada': 'Presupuesto enviado',
                                    'vista': 'El cliente lo abrió',
                                    'aprobada': 'Aprobado por el cliente',
                                    'rechazada': 'Rechazado',
                                  }[orden.cotizacionEstado] ??
                                  orden.cotizacionEstado!,
                              tono:
                                  const {
                                    'aprobada': Tono.ok,
                                    'rechazada': Tono.bad,
                                    'vista': Tono.warn,
                                  }[orden.cotizacionEstado] ??
                                  Tono.info,
                            ),
                          if (orden.calificacion != null)
                            Etiqueta(
                              '${'★' * orden.calificacion!} calificación',
                              tono: Tono.warn,
                            ),
                        ],
                      ),
                    ),
                  if (orden.comentarioCliente != null)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Aviso(
                        '“${orden.comentarioCliente}”',
                        tono: Tono.ok,
                      ),
                    ),
                  if (!orden.cerrada)
                    Row(
                      children: [
                        Expanded(
                          child: _AccionCliente(
                            icono: listo
                                ? Icons.flag_rounded
                                : Icons.request_quote_rounded,
                            texto: listo
                                ? 'Avisar que está listo'
                                : (orden.cotizacionEstado == null
                                      ? 'Enviar presupuesto'
                                      : 'Reenviar presupuesto'),
                            principal: true,
                            onTap: () => _whatsapp(
                              listo ? 'avisar-listo' : 'enviar-cotizacion',
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _AccionCliente(
                            icono: Icons.share_location_rounded,
                            texto: 'Seguimiento en vivo',
                            onTap: () => _whatsapp('enlace-seguimiento'),
                          ),
                        ),
                      ],
                    ),

                  // Recepción
                  seccion('Recepción'),
                  Panel(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          orden.motivoIngreso?.isNotEmpty == true
                              ? orden.motivoIngreso!
                              : 'Sin motivo registrado',
                          style: const TextStyle(fontSize: 16),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: Dato(
                                'Kilometraje',
                                formatoKm(orden.kilometrajeIngreso),
                              ),
                            ),
                            if (orden.checklist != null)
                              Expanded(
                                child: Dato(
                                  'Combustible',
                                  combustibleLabels[orden
                                          .checklist!
                                          .nivelCombustible] ??
                                      '${orden.checklist!.nivelCombustible}%',
                                ),
                              ),
                          ],
                        ),
                        if (orden.checklist?.observaciones?.isNotEmpty ==
                            true) ...[
                          const SizedBox(height: 14),
                          Dato(
                            'Daños al ingresar',
                            orden.checklist!.observaciones!,
                          ),
                        ],
                        const SizedBox(height: 14),
                        Row(
                          children: [
                            Expanded(
                              child: _Firma(
                                titulo: 'Firma al dejar',
                                url: orden.firmaClienteUrl,
                                onFirmar: orden.estado == 'cancelado'
                                    ? null
                                    : () => _firmar('cliente'),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: _Firma(
                                titulo: 'Firma al retirar',
                                url: orden.firmaEntregaUrl,
                                onFirmar: orden.estado == 'cancelado'
                                    ? null
                                    : () => _firmar('entrega'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // Inspección
                  seccion(
                    'Inspección',
                    accion: orden.cerrada
                        ? null
                        : TextButton(
                            onPressed: _inspeccion,
                            child: Text(
                              orden.inspeccion.isEmpty
                                  ? 'Inspeccionar'
                                  : 'Actualizar',
                            ),
                          ),
                  ),
                  if (orden.inspeccion.isEmpty)
                    Panel(
                      onTap: orden.cerrada ? null : _inspeccion,
                      child: Row(
                        children: [
                          Icon(Icons.traffic_rounded, color: c.ink3, size: 30),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              'Revisa 10 puntos en semáforo en 2 minutos. El cliente lo ve en su enlace y confía más.',
                              style: TextStyle(color: c.ink2, fontSize: 15),
                            ),
                          ),
                        ],
                      ),
                    )
                  else
                    Panel(
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          for (final p in orden.inspeccion)
                            _ChipSemaforo(estado: p.estado, texto: p.sistema),
                        ],
                      ),
                    ),

                  // Diagnóstico
                  seccion('Diagnóstico y trabajo'),
                  TextField(
                    controller: _diagnosticoCtrl,
                    enabled: !orden.cerrada,
                    minLines: 2,
                    maxLines: 6,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(
                      labelText: 'Diagnóstico',
                      alignLabelWithHint: true,
                      helperText:
                          'Toca el micrófono del teclado para dictar en vez de escribir.',
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _trabajoCtrl,
                    enabled: !orden.cerrada,
                    minLines: 2,
                    maxLines: 6,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(
                      labelText: 'Trabajo realizado',
                      alignLabelWithHint: true,
                    ),
                  ),
                  if (!orden.cerrada) ...[
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: _ocupado
                          ? null
                          : () => _patch({
                              'diagnostico': _diagnosticoCtrl.text.trim(),
                              'trabajos_realizados': _trabajoCtrl.text.trim(),
                            }, 'Guardado en el historial.'),
                      child: const Text('Guardar diagnóstico y trabajo'),
                    ),
                  ],

                  // Fotos
                  seccion('Fotos'),
                  if (orden.fotos.isNotEmpty)
                    SizedBox(
                      height: 112,
                      child: ListView.separated(
                        scrollDirection: Axis.horizontal,
                        itemCount: orden.fotos.length,
                        separatorBuilder: (_, _) => const SizedBox(width: 8),
                        itemBuilder: (_, i) {
                          final f = orden.fotos[i];
                          return ClipRRect(
                            borderRadius: BorderRadius.circular(18),
                            child: Stack(
                              children: [
                                Image.network(
                                  f.url,
                                  width: 112,
                                  height: 112,
                                  fit: BoxFit.cover,
                                  semanticLabel: 'Foto ${etiqueta(f.tipo)}',
                                  errorBuilder: (_, _, _) => Container(
                                    width: 112,
                                    color: c.raised,
                                    child: Icon(
                                      Icons.broken_image_outlined,
                                      color: c.ink3,
                                    ),
                                  ),
                                ),
                                Positioned(
                                  left: 6,
                                  bottom: 6,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 6,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: Colors.black54,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      etiqueta(f.tipo),
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 11,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          );
                        },
                      ),
                    )
                  else
                    Text(
                      'Sin fotos todavía. Sirven de evidencia de cómo llegó y cómo salió.',
                      style: TextStyle(color: c.ink3, fontSize: 15),
                    ),
                  if (!orden.cerrada) ...[
                    const SizedBox(height: 12),
                    FilledButton.tonalIcon(
                      onPressed: _ocupado ? null : _fotosRecepcion,
                      icon: const Icon(Icons.auto_awesome_motion_rounded),
                      label: const Text('Fotos de recepción guiadas'),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _ocupado ? null : () => _foto('antes'),
                            icon: const Icon(Icons.photo_camera_outlined),
                            label: const Text('Antes'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _ocupado ? null : () => _foto('despues'),
                            icon: const Icon(Icons.photo_camera_outlined),
                            label: const Text('Después'),
                          ),
                        ),
                      ],
                    ),
                  ],

                  // Trabajos y repuestos
                  seccion('Trabajos y repuestos'),
                  Panel(
                    padding: EdgeInsets.zero,
                    child: Column(
                      children: [
                        for (final d in orden.detalles) ...[
                          Opacity(
                            opacity: d.aprobado == false ? 0.5 : 1,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 16,
                                vertical: 12,
                              ),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          d.descripcion,
                                          style: TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w600,
                                            decoration: d.aprobado == false
                                                ? TextDecoration.lineThrough
                                                : null,
                                          ),
                                        ),
                                        Row(
                                          children: [
                                            Text(
                                              '${d.tipo == 'repuesto' ? 'Repuesto' : 'Mano de obra'} · ×${d.cantidad.toStringAsFixed(d.cantidad % 1 == 0 ? 0 : 2)}',
                                              style: TextStyle(
                                                color: c.ink3,
                                                fontSize: 14,
                                              ),
                                            ),
                                            if (d.aprobado == true) ...[
                                              const SizedBox(width: 6),
                                              Icon(
                                                Icons.verified_rounded,
                                                size: 16,
                                                color: c.ok,
                                              ),
                                            ],
                                            if (d.aprobado == false) ...[
                                              const SizedBox(width: 6),
                                              Text(
                                                'rechazado',
                                                style: TextStyle(
                                                  color: c.bad,
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ],
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                  Text(
                                    formatoMoneda(d.subtotal),
                                    style: const TextStyle(
                                      fontSize: 16,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          Divider(color: c.line.withValues(alpha: 0.6)),
                        ],
                        Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 16,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  orden.saldo > 0 && orden.montoPagado > 0
                                      ? 'Total · saldo ${formatoMoneda(orden.saldo)}'
                                      : 'Total',
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              Text(
                                formatoMoneda(orden.total),
                                style: const TextStyle(
                                  fontFamily: kDisplayFont,
                                  fontSize: 28,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (!orden.cerrada) ...[
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _ocupado ? null : _agregarTrabajo,
                            icon: const Icon(Icons.add_rounded),
                            label: const Text('Mano de obra'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: _ocupado ? null : _escanearRepuesto,
                            icon: const Icon(Icons.qr_code_scanner_rounded),
                            label: const Text('Repuesto'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Avance de la orden en puntos: hecho, actual (palpitando) y pendiente.
class _BarraEtapas extends StatelessWidget {
  final String estado;
  const _BarraEtapas({required this.estado});

  static const _etapas = [
    (
      ['recepcion', 'pendiente', 'diagnostico', 'esperando_aprobacion'],
      'Diagnóstico',
    ),
    (['esperando_repuestos', 'en_reparacion', 'en_proceso'], 'Reparación'),
    (['control_calidad'], 'Calidad'),
    (['listo_para_entregar', 'completado'], 'Listo'),
    (['entregado'], 'Entregado'),
  ];

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final actual = _etapas.indexWhere((e) => e.$1.contains(estado));
    return Row(
      children: [
        for (var i = 0; i < _etapas.length; i++)
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 500),
                  curve: Curves.easeOutCubic,
                  height: 6,
                  margin: const EdgeInsets.only(right: 4),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(3),
                    color: i <= actual ? c.brand : c.line,
                    boxShadow: i == actual
                        ? [
                            BoxShadow(
                              color: c.brand.withValues(alpha: 0.5),
                              blurRadius: 8,
                            ),
                          ]
                        : null,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  _etapas[i].$2,
                  maxLines: 1,
                  overflow: TextOverflow.fade,
                  softWrap: false,
                  style: TextStyle(
                    fontSize: 11.5,
                    fontWeight: i == actual ? FontWeight.w800 : FontWeight.w500,
                    color: i == actual ? c.ink : c.ink3,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

class _ChipSemaforo extends StatelessWidget {
  final String estado;
  final String? texto;
  const _ChipSemaforo({required this.estado, this.texto});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (color, fondo, label) = switch (estado) {
      'bueno' => (c.ok, c.okSoft, 'Bien'),
      'revisar' => (c.warn, c.warnSoft, 'Revisar'),
      _ => (c.bad, c.badSoft, 'Reparar'),
    };
    return AnimatedContainer(
      duration: const Duration(milliseconds: 250),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: fondo,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 10,
            height: 10,
            decoration: BoxDecoration(color: color, shape: BoxShape.circle),
          ),
          const SizedBox(width: 6),
          Text(
            texto ?? label,
            style: TextStyle(
              color: color,
              fontWeight: FontWeight.w700,
              fontSize: 14,
            ),
          ),
        ],
      ),
    );
  }
}

class _AccionCliente extends StatelessWidget {
  final IconData icono;
  final String texto;
  final VoidCallback onTap;
  final bool principal;
  const _AccionCliente({
    required this.icono,
    required this.texto,
    required this.onTap,
    this.principal = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    const verde = Color(0xFF25D366);
    return Rebote(
      onTap: onTap,
      child: Container(
        height: 92,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(22),
          color: principal ? verde : c.surface.withValues(alpha: 0.75),
          border: Border.all(
            color: principal
                ? Colors.white.withValues(alpha: 0.3)
                : Colors.white.withValues(alpha: 0.6),
          ),
          boxShadow: principal
              ? [
                  BoxShadow(
                    color: verde.withValues(alpha: 0.35),
                    blurRadius: 18,
                    offset: const Offset(0, 8),
                  ),
                ]
              : null,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icono, color: principal ? Colors.white : verde, size: 26),
            Text(
              texto,
              maxLines: 2,
              style: TextStyle(
                fontWeight: FontWeight.w700,
                fontSize: 14.5,
                height: 1.15,
                color: principal ? Colors.white : c.ink,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Firma extends StatelessWidget {
  final String titulo;
  final String? url;
  final VoidCallback? onFirmar;
  const _Firma({
    required this.titulo,
    required this.url,
    required this.onFirmar,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Rebote(
      onTap: url == null ? onFirmar : null,
      child: Container(
        height: 86,
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: c.lineStrong.withValues(alpha: 0.5)),
          color: url != null ? Colors.white : null,
        ),
        child: url != null
            ? Image.network(url!, fit: BoxFit.contain, semanticLabel: titulo)
            : Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.draw_rounded, color: c.brandText),
                  const SizedBox(height: 4),
                  Text(
                    titulo,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: c.ink2,
                    ),
                  ),
                ],
              ),
      ),
    );
  }
}
