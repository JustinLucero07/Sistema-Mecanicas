import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../glass.dart';
import '../services/api_client.dart';
import '../theme.dart';
import '../utils/format.dart';

/// Trabajos que el cliente dejó pendientes antes y paquetes de servicio, a un toque.
class AgregarRapido extends StatefulWidget {
  final int ordenId;
  final int vehiculoId;
  final Future<void> Function(Future<dynamic> Function() accion, String mensaje)
  ejecutar;
  const AgregarRapido({
    super.key,
    required this.ordenId,
    required this.vehiculoId,
    required this.ejecutar,
  });

  @override
  State<AgregarRapido> createState() => _AgregarRapidoState();
}

class _AgregarRapidoState extends State<AgregarRapido> {
  List<dynamic> _pendientes = [];
  List<dynamic> _paquetes = [];

  @override
  void initState() {
    super.initState();
    apiClient
        .get('/api/taller/salud/${widget.vehiculoId}')
        .then((s) {
          if (mounted) setState(() => _pendientes = s['pendientes'] as List);
        })
        .catchError((_) {});
    apiClient
        .get('/api/taller/paquetes')
        .then((p) {
          if (mounted) {
            setState(
              () => _paquetes = (p as List)
                  .where((x) => x['activo'] == true)
                  .toList(),
            );
          }
        })
        .catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    if (_pendientes.isEmpty && _paquetes.isEmpty) {
      return const SizedBox.shrink();
    }
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_pendientes.isNotEmpty)
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: c.warnSoft,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.history_rounded, color: c.warn, size: 20),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Quedó pendiente de la visita anterior',
                          style: TextStyle(
                            color: c.warn,
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  for (final p in _pendientes)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              '${p['descripcion']} · ${formatoMoneda(p['subtotal'] as num)}',
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                          FilledButton.tonal(
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(0, 38),
                            ),
                            onPressed: () async {
                              HapticFeedback.lightImpact();
                              await widget.ejecutar(
                                () => apiClient.post(
                                  '/api/ordenes/${widget.ordenId}/retomar-pendiente/${p['id']}',
                                ),
                                '“${p['descripcion']}” agregado.',
                              );
                              if (mounted) {
                                setState(() => _pendientes.remove(p));
                              }
                            },
                            child: const Text('Agregar'),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          if (_paquetes.isNotEmpty) ...[
            const SizedBox(height: 12),
            SizedBox(
              height: 46,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _paquetes.length,
                separatorBuilder: (_, _) => const SizedBox(width: 8),
                itemBuilder: (_, i) {
                  final p = _paquetes[i];
                  return Rebote(
                    onTap: () => widget.ejecutar(
                      () => apiClient.post(
                        '/api/ordenes/${widget.ordenId}/paquete/${p['id']}',
                      ),
                      'Paquete “${p['nombre']}” agregado.',
                    ),
                    child: Vidrio(
                      desenfoque: false,
                      radio: BorderRadius.circular(23),
                      padding: const EdgeInsets.fromLTRB(6, 6, 14, 6),
                      child: Row(
                        children: [
                          CircleAvatar(
                            radius: 16,
                            backgroundColor: c.brandSoft,
                            child: Icon(
                              Icons.add_rounded,
                              size: 18,
                              color: c.brandText,
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            p['nombre'],
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 14.5,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            formatoMoneda(p['total'] as num),
                            style: TextStyle(color: c.ink3, fontSize: 14),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }
}
