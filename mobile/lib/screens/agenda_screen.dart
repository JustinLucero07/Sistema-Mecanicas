import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../glass.dart';
import '../services/api_client.dart';
import '../theme.dart';
import '../widgets.dart';
import 'orden_detalle_screen.dart';

/// Citas de los próximos días, agrupadas por fecha.
class AgendaScreen extends StatefulWidget {
  const AgendaScreen({super.key});

  @override
  State<AgendaScreen> createState() => _AgendaScreenState();
}

class _AgendaScreenState extends State<AgendaScreen> {
  List<dynamic>? _citas;
  String? _error;

  static const _dias = [
    'lunes',
    'martes',
    'miércoles',
    'jueves',
    'viernes',
    'sábado',
    'domingo',
  ];
  static const _meses = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  String _iso(DateTime d) =>
      '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

  Future<void> _cargar() async {
    final hoy = DateTime.now();
    try {
      final data =
          await apiClient.get(
                '/api/agenda/citas?desde=${_iso(hoy)}&hasta=${_iso(hoy.add(const Duration(days: 14)))}',
              )
              as List;
      if (mounted) setState(() => _citas = data);
    } catch (e) {
      if (mounted) {
        setState(
          () => _error = mensajeError(e, 'No se pudo cargar la agenda.'),
        );
      }
    }
  }

  Future<void> _acciones(Map<String, dynamic> cita) async {
    final c = context.c;
    await mostrarHojaVidrio(
      context,
      builder: (ctx) {
        Widget fila(IconData i, String t, VoidCallback f, {Color? color}) =>
            ListTile(
              leading: Icon(i, color: color ?? c.ink2),
              title: Text(
                t,
                style: TextStyle(
                  fontSize: 16.5,
                  fontWeight: FontWeight.w600,
                  color: color,
                ),
              ),
              onTap: () {
                Navigator.pop(ctx);
                f();
              },
            );
        return Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 8, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
                child: Text(
                  cita['tipo_servicio'],
                  style: displayStyle(ctx, size: 26),
                ),
              ),
              if (cita['vehiculo_id'] != null)
                fila(
                  Icons.play_circle_fill_rounded,
                  'Llegó: abrir orden',
                  () => _abrirOrden(cita),
                  color: c.brandText,
                ),
              fila(
                Icons.chat_rounded,
                'Recordar por WhatsApp',
                () => _recordar(cita),
              ),
              if (cita['estado'] == 'programada')
                fila(
                  Icons.check_circle_outline_rounded,
                  'Marcar confirmada',
                  () => _estado(cita, 'confirmada'),
                ),
              fila(
                Icons.person_off_outlined,
                'No asistió',
                () => _estado(cita, 'no_asistio'),
              ),
              fila(
                Icons.cancel_outlined,
                'Cancelar cita',
                () => _estado(cita, 'cancelada'),
                color: c.bad,
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _estado(Map<String, dynamic> cita, String estado) async {
    try {
      await apiClient.patch('/api/agenda/citas/${cita['id']}', {
        'estado': estado,
      }, true);
      _cargar();
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo actualizar.'),
          error: e is! EnCola,
        );
      }
    }
  }

  Future<void> _recordar(Map<String, dynamic> cita) async {
    try {
      final r = await apiClient.get(
        '/api/agenda/citas/${cita['id']}/recordatorio?enviar=true',
      );
      if (r['enviado'] == true) {
        if (mounted) avisar(context, 'Recordatorio enviado por WhatsApp.');
      } else {
        await launchUrl(
          Uri.parse(r['whatsapp_url']),
          mode: LaunchMode.externalApplication,
        );
      }
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo abrir WhatsApp.'),
          error: true,
        );
      }
    }
  }

  Future<void> _abrirOrden(Map<String, dynamic> cita) async {
    try {
      final o = await apiClient.post('/api/ordenes', {
        'vehiculo_id': cita['vehiculo_id'],
        'cliente_id': cita['cliente_id'],
        'mecanico_id': cita['mecanico_asignado_id'],
        'motivo_ingreso': [
          cita['tipo_servicio'],
          cita['notas'],
        ].where((e) => e != null && '$e'.isNotEmpty).join('. '),
      });
      await apiClient.patch('/api/agenda/citas/${cita['id']}', {
        'estado': 'completada',
      });
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => OrdenDetalleScreen(ordenId: o['id'])),
      );
      _cargar();
    } catch (e) {
      if (mounted) {
        avisar(
          context,
          mensajeError(e, 'No se pudo abrir la orden.'),
          error: true,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final citas = (_citas ?? [])
        .where((x) => !['cancelada', 'completada'].contains(x['estado']))
        .toList();
    final grupos = <String, List<dynamic>>{};
    for (final cita in citas) {
      final d = DateTime.parse(cita['fecha_inicio']).toLocal();
      grupos.putIfAbsent(_iso(d), () => []).add(cita);
    }
    final hoy = _iso(DateTime.now());
    final manana = _iso(DateTime.now().add(const Duration(days: 1)));

    return Scaffold(
      body: RefreshIndicator(
        onRefresh: _cargar,
        edgeOffset: 120,
        child: CustomScrollView(
          physics: const BouncingScrollPhysics(
            parent: AlwaysScrollableScrollPhysics(),
          ),
          slivers: [
            TituloGrande(
              titulo: 'Agenda',
              subtitulo: citas.isEmpty
                  ? 'Próximas dos semanas'
                  : '${citas.length} cita(s) próximas',
            ),
            if (_error != null)
              SliverPadding(
                padding: const EdgeInsets.all(16),
                sliver: SliverToBoxAdapter(child: Aviso(_error!)),
              )
            else if (_citas == null)
              const SliverFillRemaining(
                child: Center(child: CircularProgressIndicator()),
              )
            else if (citas.isEmpty)
              const SliverFillRemaining(
                child: Vacio(
                  icono: Icons.event_available_rounded,
                  titulo: 'Sin citas próximas',
                  descripcion: 'Las citas se agendan desde la web, en Agenda.',
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 130),
                sliver: SliverList.list(
                  children: [
                    for (final e in grupos.entries) ...[
                      Padding(
                        padding: const EdgeInsets.only(
                          top: 14,
                          bottom: 8,
                          left: 4,
                        ),
                        child: Text(
                          e.key == hoy
                              ? 'Hoy'
                              : e.key == manana
                              ? 'Mañana'
                              : () {
                                  final d = DateTime.parse(e.key);
                                  return '${_dias[d.weekday - 1]} ${d.day} ${_meses[d.month - 1]}';
                                }(),
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.4,
                            color: e.key == hoy ? c.brandText : c.ink3,
                          ),
                        ),
                      ),
                      for (final cita in e.value)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 10),
                          child: Panel(
                            onTap: () => _acciones(cita),
                            padding: const EdgeInsets.all(14),
                            child: Row(
                              children: [
                                Container(
                                  width: 58,
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 8,
                                  ),
                                  decoration: BoxDecoration(
                                    color: c.brandSoft,
                                    borderRadius: BorderRadius.circular(14),
                                  ),
                                  child: Text(
                                    () {
                                      final d = DateTime.parse(
                                        cita['fecha_inicio'],
                                      ).toLocal();
                                      return '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
                                    }(),
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontFamily: kDisplayFont,
                                      fontSize: 20,
                                      fontWeight: FontWeight.w700,
                                      color: c.brandText,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        cita['tipo_servicio'],
                                        style: const TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      Text(
                                        [
                                          cita['cliente']?['nombre'],
                                          cita['mecanico']?['nombre'],
                                        ].where((x) => x != null).join(' · '),
                                        style: TextStyle(
                                          color: c.ink3,
                                          fontSize: 14,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                if (cita['vehiculo'] != null)
                                  PlateBadge(
                                    cita['vehiculo']['placa'],
                                    scale: 0.7,
                                  ),
                              ],
                            ),
                          ),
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
