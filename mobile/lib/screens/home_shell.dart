import 'dart:async';

import 'package:flutter/material.dart';
import '../glass.dart';
import '../services/api_client.dart';
import '../services/avisos_sistema.dart';
import '../theme.dart';
import 'agenda_screen.dart';
import 'clientes_screen.dart';
import 'escanear_placa_screen.dart';
import 'taller_screen.dart';
import 'vehiculos_screen.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with WidgetsBindingObserver {
  int _index = 0;
  Timer? _sync;

  static const _screens = [
    TallerScreen(),
    AgendaScreen(),
    VehiculosScreen(),
    ClientesScreen(),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Reenvía cada tanto los cambios que quedaron en cola por falta de señal.
    _sync = Timer.periodic(const Duration(seconds: 20), (_) {
      _sincronizar();
      AvisosSistema.instancia.revisar();
    });
    AvisosSistema.instancia.iniciar().then((_) => AvisosSistema.instancia.revisar());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _sync?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _sincronizar();
  }

  Future<void> _sincronizar() async {
    if (estadoRed.value.pendientes == 0 && estadoRed.value.enLinea) return;
    final n = await apiClient.sincronizar();
    if (n > 0 && mounted) {
      avisar(
        context,
        n == 1
            ? 'Se envió 1 cambio pendiente.'
            : 'Se enviaron $n cambios pendientes.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      extendBody: true,
      // IndexedStack conserva la lista y el scroll de cada pestaña.
      body: Stack(
        children: [
          IndexedStack(index: _index, children: _screens),
          const Positioned(left: 0, right: 0, top: 0, child: _AvisoSinSenal()),
        ],
      ),
      bottomNavigationBar: BarraFlotante(
        indice: _index,
        onCambio: (i) => setState(() => _index = i),
        destinos: const [
          DestinoBarra(Icons.build_outlined, Icons.build_rounded, 'Taller'),
          DestinoBarra(
            Icons.calendar_today_outlined,
            Icons.calendar_today_rounded,
            'Agenda',
          ),
          DestinoBarra(
            Icons.directions_car_outlined,
            Icons.directions_car_rounded,
            'Vehículos',
          ),
          DestinoBarra(
            Icons.people_outline_rounded,
            Icons.people_rounded,
            'Clientes',
          ),
        ],
        iconoAccion: Icons.center_focus_strong_rounded,
        etiquetaAccion: 'Escanear placa',
        onAccion: () => Navigator.of(
          context,
        ).push(MaterialPageRoute(builder: (_) => const EscanearPlacaScreen())),
      ),
    );
  }
}

/// Píldora discreta arriba cuando no hay señal o hay cambios por enviar.
class _AvisoSinSenal extends StatelessWidget {
  const _AvisoSinSenal();

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ValueListenableBuilder<EstadoRed>(
      valueListenable: estadoRed,
      builder: (context, red, _) {
        final visible = !red.enLinea || red.pendientes > 0;
        final texto = !red.enLinea
            ? (red.pendientes > 0
                  ? 'Sin señal · ${red.pendientes} cambio(s) por enviar'
                  : 'Sin señal · mostrando lo último guardado')
            : 'Enviando ${red.pendientes} cambio(s)…';
        return SafeArea(
          bottom: false,
          child: AnimatedSlide(
            offset: visible ? Offset.zero : const Offset(0, -2),
            duration: const Duration(milliseconds: 380),
            curve: Curves.easeOutBack,
            child: Center(
              child: Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Vidrio(
                  tinte: red.enLinea ? c.info : c.warn,
                  opacidad: 0.9,
                  radio: BorderRadius.circular(20),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 14,
                    vertical: 7,
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        red.enLinea
                            ? Icons.sync_rounded
                            : Icons.cloud_off_rounded,
                        size: 16,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        texto,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
