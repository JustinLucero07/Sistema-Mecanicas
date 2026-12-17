import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../glass.dart';

/// Lector de códigos de barras de repuestos. Devuelve el texto leído.
class EscanerCodigoScreen extends StatefulWidget {
  const EscanerCodigoScreen({super.key});

  @override
  State<EscanerCodigoScreen> createState() => _EscanerCodigoScreenState();
}

class _EscanerCodigoScreenState extends State<EscanerCodigoScreen> {
  final _ctrl = MobileScannerController(
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _listo = false;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          MobileScanner(
            controller: _ctrl,
            onDetect: (captura) {
              final valor = captura.barcodes.firstOrNull?.rawValue;
              if (_listo || valor == null || valor.isEmpty) return;
              _listo = true;
              HapticFeedback.mediumImpact();
              Navigator.of(context).pop(valor);
            },
            errorBuilder: (context, error) => Center(
              child: Padding(
                padding: const EdgeInsets.all(32),
                child: Text(
                  'No se pudo abrir la cámara. Revisa el permiso en los ajustes del teléfono.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 16),
                ),
              ),
            ),
          ),
          Center(
            child: Container(
              width: 280,
              height: 170,
              decoration: BoxDecoration(
                border: Border.all(color: Colors.white, width: 3),
                borderRadius: BorderRadius.circular(22),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  Row(
                    children: [
                      BotonVidrio(
                        icono: Icons.close_rounded,
                        tooltip: 'Cerrar',
                        onTap: () => Navigator.of(context).pop(),
                      ),
                      const Spacer(),
                      BotonVidrio(
                        icono: Icons.flashlight_on_rounded,
                        tooltip: 'Linterna',
                        onTap: () => _ctrl.toggleTorch(),
                      ),
                    ],
                  ),
                  const Spacer(),
                  Vidrio(
                    tinte: Colors.black,
                    opacidad: 0.5,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 12,
                    ),
                    child: const Text(
                      'Apunta al código de barras del repuesto',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
