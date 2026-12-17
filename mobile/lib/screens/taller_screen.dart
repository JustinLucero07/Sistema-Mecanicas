import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../glass.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_service.dart';
import '../theme.dart';
import '../utils/format.dart';
import '../widgets.dart';
import 'cuenta_screen.dart';
import 'escanear_placa_screen.dart';
import 'notificaciones_screen.dart';
import 'orden_detalle_screen.dart';

/// Inicio del mecánico: el trabajo en curso, identificar un vehículo y los autos del taller.
class TallerScreen extends StatefulWidget {
  const TallerScreen({super.key});

  @override
  State<TallerScreen> createState() => _TallerScreenState();
}

class _TallerScreenState extends State<TallerScreen> {
  List<OrdenTrabajo>? _ordenes;
  OrdenTrabajo? _activa;
  int _avisos = 0;
  String? _error;
  bool _soloMias = true;
  Timer? _refresco;

  @override
  void initState() {
    super.initState();
    _cargar();
    _refresco = Timer.periodic(const Duration(seconds: 45), (_) => _cargar());
  }

  @override
  void dispose() {
    _refresco?.cancel();
    super.dispose();
  }

  Future<void> _cargar() async {
    try {
      final data = await apiClient.get('/api/ordenes?abiertas=true') as List;
      final activa = await apiClient
          .get('/api/ordenes/trabajo/activo')
          .catchError((_) => null);
      final avisos = await apiClient
          .get('/api/notificaciones')
          .catchError((_) => null);
      if (!mounted) return;
      setState(() {
        _ordenes = data
            .map((o) => OrdenTrabajo.fromJson(o))
            .where((o) => !o.cerrada)
            .toList();
        _activa = activa is Map<String, dynamic>
            ? OrdenTrabajo.fromJson(activa)
            : null;
        _avisos = avisos is Map ? (avisos['sin_leer'] as int? ?? 0) : _avisos;
        _error = null;
      });
    } catch (e) {
      if (mounted) {
        setState(
          () => _error = mensajeError(e, 'No se pudieron cargar las órdenes.'),
        );
      }
    }
  }

  Future<void> _abrir(Widget pantalla) async {
    await Navigator.of(
      context,
    ).push(MaterialPageRoute(builder: (_) => pantalla));
    _cargar();
  }

  /// Deslizar una tarjeta: la orden pasa al siguiente estado del flujo.
  Future<bool> _avanzar(OrdenTrabajo orden) async {
    final siguiente = siguienteEstado(orden.estado);
    if (siguiente == null) return false;
    HapticFeedback.mediumImpact();
    final anterior = orden.estado;
    try {
      await apiClient.patch('/api/ordenes/${orden.id}', {
        'estado': siguiente,
      }, true);
      if (!mounted) return false;
      avisar(
        context,
        '${orden.vehiculo?.placa ?? orden.numero} → ${estadoOrden(siguiente).$1}',
        accion: 'Deshacer',
        onAccion: () async {
          await apiClient
              .patch('/api/ordenes/${orden.id}', {'estado': anterior}, true)
              .catchError((_) => null);
          _cargar();
        },
      );
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo cambiar el estado.'),
          error: e is! EnCola,
        );
      }
    }
    _cargar();
    return false; // la tarjeta vuelve a su sitio; la lista se recarga con el estado nuevo
  }

  Future<void> _pausar() async {
    final a = _activa;
    if (a == null) return;
    HapticFeedback.lightImpact();
    try {
      await apiClient.post('/api/ordenes/${a.id}/cronometro/pausar');
      _cargar();
    } catch (e) {
      if (mounted) {
        avisar(context, mensajeError(e, 'No se pudo pausar.'), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final auth = context.watch<AuthService>();
    final todas = _ordenes ?? [];
    final mias = todas.where((o) => o.mecanicoId == auth.usuarioId).toList();
    final visibles = auth.esMecanico && _soloMias ? mias : todas;
    final hora = DateTime.now().hour;
    final saludo = hora < 12
        ? 'Buenos días'
        : (hora < 19 ? 'Buenas tardes' : 'Buenas noches');

    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _cargar,
        edgeOffset: 140,
        child: CustomScrollView(
          physics: const BouncingScrollPhysics(
            parent: AlwaysScrollableScrollPhysics(),
          ),
          slivers: [
            TituloGrande(
              titulo: 'Hola, ${auth.nombre?.split(' ').first ?? ''}',
              subtitulo: '$saludo · ${todas.length} en el taller',
              acciones: [
                BotonVidrio(
                  icono: Icons.notifications_none_rounded,
                  tooltip: 'Avisos',
                  insignia: _avisos,
                  onTap: () => _abrir(const NotificacionesScreen()),
                ),
                BotonVidrio(
                  icono: Icons.person_outline_rounded,
                  tooltip: 'Mi cuenta',
                  onTap: () => _abrir(const CuentaScreen()),
                ),
              ],
            ),
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 130),
              sliver: SliverList.list(
                children: [
                  if (_activa != null) ...[
                    _TrabajoActivo(
                      orden: _activa!,
                      onTap: () =>
                          _abrir(OrdenDetalleScreen(ordenId: _activa!.id)),
                      onPausar: _pausar,
                    ),
                    const SizedBox(height: 14),
                  ],
                  _TarjetaEscanear(
                    onTap: () => _abrir(const EscanearPlacaScreen()),
                  ),
                  const SizedBox(height: 26),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'En el taller',
                          style: displayStyle(context, size: 26),
                        ),
                      ),
                      if (_ordenes != null)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 2,
                          ),
                          decoration: BoxDecoration(
                            color: c.brandSoft,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            '${visibles.length}',
                            style: TextStyle(
                              fontFamily: kDisplayFont,
                              fontSize: 20,
                              fontWeight: FontWeight.w700,
                              color: c.brandText,
                            ),
                          ),
                        ),
                    ],
                  ),
                  if (auth.esMecanico) ...[
                    const SizedBox(height: 10),
                    SegmentedButton<bool>(
                      showSelectedIcon: false,
                      segments: [
                        ButtonSegment(
                          value: true,
                          label: Text('Mis trabajos (${mias.length})'),
                        ),
                        ButtonSegment(
                          value: false,
                          label: Text('Todo (${todas.length})'),
                        ),
                      ],
                      selected: {_soloMias},
                      onSelectionChanged: (s) {
                        HapticFeedback.selectionClick();
                        setState(() => _soloMias = s.first);
                      },
                    ),
                  ],
                  if (visibles.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 10, left: 4),
                      child: Row(
                        children: [
                          Icon(
                            Icons.swipe_right_alt_rounded,
                            size: 18,
                            color: c.ink3,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'Desliza una tarjeta para pasarla al siguiente paso',
                            style: TextStyle(color: c.ink3, fontSize: 13.5),
                          ),
                        ],
                      ),
                    ),
                  const SizedBox(height: 10),
                  if (_error != null)
                    Aviso(_error!)
                  else if (_ordenes == null)
                    const Padding(
                      padding: EdgeInsets.all(40),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (visibles.isEmpty)
                    Vacio(
                      icono: Icons.directions_car_outlined,
                      titulo: auth.esMecanico && _soloMias
                          ? 'No tienes trabajos asignados'
                          : 'No hay vehículos en el taller',
                      descripcion:
                          auth.esMecanico && _soloMias && todas.isNotEmpty
                          ? 'Hay ${todas.length} en el taller sin asignarte.'
                          : 'Identifica un vehículo para abrirle una orden.',
                      accion: auth.esMecanico && _soloMias && todas.isNotEmpty
                          ? TextButton(
                              onPressed: () =>
                                  setState(() => _soloMias = false),
                              child: const Text('Ver todo el taller'),
                            )
                          : null,
                    )
                  else
                    for (final (i, orden) in visibles.indexed)
                      _Entrada(
                        indice: i,
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: siguienteEstado(orden.estado) == null
                              ? OrdenTile(
                                  orden: orden,
                                  onTap: () => _abrir(
                                    OrdenDetalleScreen(ordenId: orden.id),
                                  ),
                                )
                              : Dismissible(
                                  key: ValueKey(
                                    'orden-${orden.id}-${orden.estado}',
                                  ),
                                  direction: DismissDirection.startToEnd,
                                  confirmDismiss: (_) => _avanzar(orden),
                                  background: _FondoDeslizar(
                                    texto: estadoOrden(
                                      siguienteEstado(orden.estado)!,
                                    ).$1,
                                  ),
                                  child: OrdenTile(
                                    orden: orden,
                                    onTap: () => _abrir(
                                      OrdenDetalleScreen(ordenId: orden.id),
                                    ),
                                  ),
                                ),
                        ),
                      ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Las tarjetas entran deslizándose y apareciendo, escalonadas.
class _Entrada extends StatelessWidget {
  final int indice;
  final Widget child;
  const _Entrada({required this.indice, required this.child});

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: 380 + (indice.clamp(0, 8) * 60)),
      curve: Curves.easeOutCubic,
      builder: (context, t, child) => Opacity(
        opacity: t,
        child: Transform.translate(
          offset: Offset(0, 18 * (1 - t)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

class _FondoDeslizar extends StatelessWidget {
  final String texto;
  const _FondoDeslizar({required this.texto});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      alignment: Alignment.centerLeft,
      padding: const EdgeInsets.symmetric(horizontal: 22),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(20),
        gradient: LinearGradient(
          colors: [c.brand, c.brand.withValues(alpha: 0.6)],
        ),
      ),
      child: Row(
        children: [
          Icon(Icons.arrow_forward_rounded, color: c.brandInk),
          const SizedBox(width: 8),
          Text(
            texto,
            style: TextStyle(
              color: c.brandInk,
              fontSize: 16,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _TarjetaEscanear extends StatelessWidget {
  final VoidCallback onTap;
  const _TarjetaEscanear({required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Rebote(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(26),
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color.lerp(c.brand, Colors.white, 0.12)!,
              c.brand,
              Color.lerp(c.brand, Colors.black, 0.25)!,
            ],
          ),
          border: Border.all(color: Colors.white.withValues(alpha: 0.3)),
          boxShadow: [
            BoxShadow(
              color: c.brand.withValues(alpha: 0.35),
              blurRadius: 30,
              offset: const Offset(0, 14),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              width: 58,
              height: 58,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.18),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(color: Colors.white.withValues(alpha: 0.35)),
              ),
              child: Icon(
                Icons.center_focus_strong_rounded,
                size: 32,
                color: c.brandInk,
              ),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Identificar vehículo',
                    style: TextStyle(
                      fontFamily: kDisplayFont,
                      fontSize: 27,
                      fontWeight: FontWeight.w700,
                      height: 1.05,
                      color: c.brandInk,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    'Foto de la placa o escríbela',
                    style: TextStyle(
                      fontSize: 15,
                      color: c.brandInk.withValues(alpha: 0.85),
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.arrow_forward_ios_rounded, color: c.brandInk, size: 18),
          ],
        ),
      ),
    );
  }
}

/// El auto en el que estoy trabajando, con el tiempo corriendo en vivo.
class _TrabajoActivo extends StatefulWidget {
  final OrdenTrabajo orden;
  final VoidCallback onTap;
  final VoidCallback onPausar;
  const _TrabajoActivo({
    required this.orden,
    required this.onTap,
    required this.onPausar,
  });

  @override
  State<_TrabajoActivo> createState() => _TrabajoActivoState();
}

class _TrabajoActivoState extends State<_TrabajoActivo> {
  Timer? _t;

  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final o = widget.orden;
    return Rebote(
      onTap: widget.onTap,
      child: Vidrio(
        padding: const EdgeInsets.all(16),
        radio: BorderRadius.circular(26),
        tinte: c.brandSoft,
        opacidad: 0.8,
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const _Pulso(),
                      const SizedBox(width: 8),
                      Text(
                        'TRABAJANDO AHORA',
                        style: TextStyle(
                          fontSize: 12,
                          letterSpacing: 1.2,
                          fontWeight: FontWeight.w800,
                          color: c.brandText,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    formatoDuracion(o.tiempoTrabajado),
                    style: TextStyle(
                      fontFamily: kDisplayFont,
                      fontSize: 44,
                      fontWeight: FontWeight.w700,
                      height: 1,
                      color: c.ink,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      PlateBadge(o.vehiculo?.placa ?? '—', scale: 0.7),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          o.vehiculo?.nombre ?? '',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(color: c.ink2, fontSize: 14.5),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Rebote(
              onTap: widget.onPausar,
              escala: 0.88,
              child: Container(
                width: 60,
                height: 60,
                decoration: BoxDecoration(
                  color: c.surface,
                  shape: BoxShape.circle,
                  border: Border.all(color: c.line),
                ),
                child: Icon(Icons.pause_rounded, size: 32, color: c.ink),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Pulso extends StatefulWidget {
  const _Pulso();
  @override
  State<_Pulso> createState() => _PulsoState();
}

class _PulsoState extends State<_Pulso> with SingleTickerProviderStateMixin {
  late final AnimationController _a = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1400),
  )..repeat();

  @override
  void dispose() {
    _a.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return AnimatedBuilder(
      animation: _a,
      builder: (_, _) => Container(
        width: 10,
        height: 10,
        decoration: BoxDecoration(
          color: c.ok,
          shape: BoxShape.circle,
          boxShadow: [
            BoxShadow(
              color: c.ok.withValues(alpha: 0.6 * (1 - _a.value)),
              spreadRadius: 8 * _a.value,
            ),
          ],
        ),
      ),
    );
  }
}
