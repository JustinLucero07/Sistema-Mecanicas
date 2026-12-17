import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme.dart';

/// Firma con el dedo. Devuelve un PNG con fondo blanco.
class FirmaPad extends StatefulWidget {
  final String titulo;
  final String descripcion;
  const FirmaPad({super.key, required this.titulo, required this.descripcion});

  @override
  State<FirmaPad> createState() => _FirmaPadState();
}

class _FirmaPadState extends State<FirmaPad> {
  final List<List<Offset>> _trazos = [];
  Size _tam = Size.zero;

  Future<Uint8List> _exportar() async {
    final rec = ui.PictureRecorder();
    final canvas = Canvas(rec);
    canvas.drawRect(Offset.zero & _tam, Paint()..color = Colors.white);
    _Pintor(_trazos).paint(canvas, _tam);
    final img = await rec.endRecording().toImage(
      _tam.width.ceil(),
      _tam.height.ceil(),
    );
    final data = await img.toByteData(format: ui.ImageByteFormat.png);
    return data!.buffer.asUint8List();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 8, 18, 18),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(widget.titulo, style: displayStyle(context, size: 26)),
          const SizedBox(height: 4),
          Text(
            widget.descripcion,
            style: TextStyle(color: c.ink3, fontSize: 14.5),
          ),
          const SizedBox(height: 14),
          ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: Container(
              height: 220,
              color: Colors.white,
              child: LayoutBuilder(
                builder: (context, caja) {
                  _tam = Size(caja.maxWidth, caja.maxHeight);
                  return GestureDetector(
                    onPanStart: (d) =>
                        setState(() => _trazos.add([d.localPosition])),
                    onPanUpdate: (d) =>
                        setState(() => _trazos.last.add(d.localPosition)),
                    child: CustomPaint(
                      painter: _Pintor(_trazos),
                      size: Size.infinite,
                      child: _trazos.isEmpty
                          ? const Center(
                              child: Text(
                                'Firme aquí',
                                style: TextStyle(
                                  color: Color(0xFF94A3B8),
                                  fontSize: 18,
                                ),
                              ),
                            )
                          : null,
                    ),
                  );
                },
              ),
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: _trazos.isEmpty
                      ? null
                      : () => setState(_trazos.clear),
                  child: const Text('Borrar'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                flex: 2,
                child: FilledButton(
                  onPressed: _trazos.isEmpty
                      ? null
                      : () async {
                          HapticFeedback.mediumImpact();
                          final png = await _exportar();
                          if (context.mounted) Navigator.of(context).pop(png);
                        },
                  child: const Text('Guardar firma'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Pintor extends CustomPainter {
  final List<List<Offset>> trazos;
  _Pintor(this.trazos);

  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = const Color(0xFF0F172A)
      ..strokeWidth = 2.8
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..style = PaintingStyle.stroke;
    for (final t in trazos) {
      if (t.length == 1) {
        canvas.drawCircle(t.first, 1.4, p..style = PaintingStyle.fill);
        p.style = PaintingStyle.stroke;
        continue;
      }
      final path = Path()..moveTo(t.first.dx, t.first.dy);
      for (final pt in t.skip(1)) {
        path.lineTo(pt.dx, pt.dy);
      }
      canvas.drawPath(path, p);
    }
    final linea = Paint()
      ..color = const Color(0xFFCBD5E1)
      ..strokeWidth = 1;
    canvas.drawLine(
      Offset(24, size.height - 40),
      Offset(size.width - 24, size.height - 40),
      linea,
    );
  }

  @override
  bool shouldRepaint(covariant _Pintor old) => true;
}
