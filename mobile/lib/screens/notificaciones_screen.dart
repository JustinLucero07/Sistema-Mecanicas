import 'package:flutter/material.dart';
import '../glass.dart';
import '../services/api_client.dart';
import '../theme.dart';
import '../widgets.dart';
import 'orden_detalle_screen.dart';

class NotificacionesScreen extends StatefulWidget {
  const NotificacionesScreen({super.key});

  @override
  State<NotificacionesScreen> createState() => _NotificacionesScreenState();
}

class _NotificacionesScreenState extends State<NotificacionesScreen> {
  List<dynamic>? _items;
  String? _error;

  static const _iconos = {
    'asignacion': Icons.assignment_ind_rounded,
    'aprobacion': Icons.verified_rounded,
    'cotizacion_vista': Icons.visibility_rounded,
    'listo': Icons.flag_rounded,
    'calificacion': Icons.star_rounded,
    'cita': Icons.event_rounded,
  };

  @override
  void initState() {
    super.initState();
    _cargar();
  }

  Future<void> _cargar() async {
    try {
      final b = await apiClient.get('/api/notificaciones');
      if (mounted) setState(() => _items = b['items']);
    } catch (e) {
      if (mounted) {
        setState(
          () => _error = mensajeError(e, 'No se pudieron cargar los avisos.'),
        );
      }
    }
  }

  Future<void> _abrir(Map<String, dynamic> n) async {
    if (n['leida_en'] == null) {
      apiClient.post('/api/notificaciones/${n['id']}/leer').ignore();
    }
    final enlace = n['enlace'] as String?;
    final m = enlace != null
        ? RegExp(r'^/ordenes/(\d+)').firstMatch(enlace)
        : null;
    if (m != null) {
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => OrdenDetalleScreen(ordenId: int.parse(m.group(1)!)),
        ),
      );
    }
    _cargar();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final items = _items ?? [];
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
              titulo: 'Avisos',
              atras: true,
              acciones: [
                if (items.any((n) => n['leida_en'] == null))
                  TextButton(
                    onPressed: () async {
                      await apiClient.post('/api/notificaciones/leer-todas');
                      _cargar();
                    },
                    child: const Text('Leer todo'),
                  ),
              ],
            ),
            if (_error != null)
              SliverPadding(
                padding: const EdgeInsets.all(16),
                sliver: SliverToBoxAdapter(child: Aviso(_error!)),
              )
            else if (_items == null)
              const SliverFillRemaining(
                child: Center(child: CircularProgressIndicator()),
              )
            else if (items.isEmpty)
              const SliverFillRemaining(
                child: Vacio(
                  icono: Icons.notifications_none_rounded,
                  titulo: 'Todo al día',
                  descripcion:
                      'Aquí verás cuando te asignen un auto o un cliente apruebe.',
                ),
              )
            else
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 40),
                sliver: SliverList.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (context, i) {
                    final n = items[i] as Map<String, dynamic>;
                    final nueva = n['leida_en'] == null;
                    return Panel(
                      onTap: () => _abrir(n),
                      padding: const EdgeInsets.all(14),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          CircleAvatar(
                            radius: 20,
                            backgroundColor: nueva ? c.brandSoft : c.raised,
                            child: Icon(
                              _iconos[n['tipo']] ?? Icons.notifications_rounded,
                              color: nueva ? c.brandText : c.ink3,
                              size: 20,
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  n['titulo'],
                                  style: TextStyle(
                                    fontSize: 16,
                                    fontWeight: nueva
                                        ? FontWeight.w700
                                        : FontWeight.w500,
                                  ),
                                ),
                                if (n['mensaje'] != null)
                                  Text(
                                    n['mensaje'],
                                    style: TextStyle(
                                      color: c.ink3,
                                      fontSize: 14,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          if (nueva)
                            Container(
                              width: 9,
                              height: 9,
                              margin: const EdgeInsets.only(top: 6),
                              decoration: BoxDecoration(
                                color: c.brand,
                                shape: BoxShape.circle,
                              ),
                            ),
                        ],
                      ),
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}
