import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'glass.dart';
import 'services/api_client.dart';
import 'theme.dart';

/// Anillo animado con el puntaje de salud del vehículo (0-100).
class SaludGauge extends StatelessWidget {
  final int puntaje;
  final String nivel;
  final double tam;
  const SaludGauge({
    super.key,
    required this.puntaje,
    required this.nivel,
    this.tam = 120,
  });

  static (String, Color) estilo(BuildContext context, String nivel) {
    final c = context.c;
    return switch (nivel) {
      'excelente' => ('Excelente', c.ok),
      'bueno' => ('Bueno', const Color(0xFF3DB5AC)),
      'atencion' => ('Atención', const Color(0xFFE8A317)),
      _ => ('Crítico', c.bad),
    };
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final (label, color) = estilo(context, nivel);
    return Semantics(
      label: 'Salud del vehículo: $puntaje de 100, $label',
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: 0, end: puntaje.toDouble()),
        duration: const Duration(milliseconds: 1200),
        curve: Curves.easeOutCubic,
        builder: (context, v, _) => SizedBox(
          width: tam,
          height: tam,
          child: CustomPaint(
            painter: _Anillo(v / 100, color, c.line),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    '${v.round()}',
                    style: TextStyle(
                      fontFamily: kDisplayFont,
                      fontSize: tam / 3.2,
                      fontWeight: FontWeight.w700,
                      height: 1,
                    ),
                  ),
                  Text(
                    label,
                    style: TextStyle(
                      color: color,
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Anillo extends CustomPainter {
  final double valor;
  final Color color;
  final Color fondo;
  _Anillo(this.valor, this.color, this.fondo);

  @override
  void paint(Canvas canvas, Size size) {
    const inicio = math.pi * 0.75;
    const barrido = math.pi * 1.5;
    final rect = Rect.fromLTWH(8, 8, size.width - 16, size.height - 16);
    Paint p(Color c) => Paint()
      ..color = c
      ..style = PaintingStyle.stroke
      ..strokeWidth = 10
      ..strokeCap = StrokeCap.round;
    canvas.drawArc(rect, inicio, barrido, false, p(fondo));
    canvas.drawArc(
      rect,
      inicio,
      barrido * valor,
      false,
      p(color)..maskFilter = const MaskFilter.blur(BlurStyle.solid, 3),
    );
  }

  @override
  bool shouldRepaint(covariant _Anillo old) =>
      old.valor != valor || old.color != color;
}

/// Tarjeta de salud que se carga sola para un vehículo.
class TarjetaSalud extends StatefulWidget {
  final int vehiculoId;
  const TarjetaSalud({super.key, required this.vehiculoId});

  @override
  State<TarjetaSalud> createState() => _TarjetaSaludState();
}

class _TarjetaSaludState extends State<TarjetaSalud> {
  Map<String, dynamic>? _s;

  @override
  void initState() {
    super.initState();
    apiClient
        .get('/api/taller/salud/${widget.vehiculoId}')
        .then((s) {
          if (mounted) setState(() => _s = s);
        })
        .catchError((_) {});
  }

  @override
  Widget build(BuildContext context) {
    final s = _s;
    if (s == null) return const SizedBox.shrink();
    final c = context.c;
    final factores = (s['factores'] as List).cast<Map<String, dynamic>>();
    return Vidrio(
      padding: const EdgeInsets.all(14),
      radio: BorderRadius.circular(24),
      child: Row(
        children: [
          SaludGauge(puntaje: s['puntaje'], nivel: s['nivel'], tam: 112),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Salud del vehículo',
                  style: displayStyle(context, size: 21),
                ),
                const SizedBox(height: 4),
                for (final f in factores.take(3))
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          switch (f['tono']) {
                            'ok' => Icons.check_circle_rounded,
                            'bad' => Icons.cancel_rounded,
                            'warn' => Icons.warning_rounded,
                            _ => Icons.info_rounded,
                          },
                          size: 15,
                          color: switch (f['tono']) {
                            'ok' => c.ok,
                            'bad' => c.bad,
                            'warn' => c.warn,
                            _ => c.info,
                          },
                        ),
                        const SizedBox(width: 5),
                        Expanded(
                          child: Text(
                            f['texto'],
                            style: TextStyle(fontSize: 13.5, color: c.ink2),
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
