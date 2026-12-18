import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'theme.dart';

final _voz = SpeechToText();
bool? _vozDisponible;

/// Campo de texto con micrófono: el mecánico dicta en vez de escribir con guantes.
/// Si el teléfono no tiene reconocimiento de voz, el botón no aparece.
class CampoDictado extends StatefulWidget {
  final TextEditingController controller;
  final String label;
  final bool enabled;
  final String? ayuda;
  const CampoDictado({
    super.key,
    required this.controller,
    required this.label,
    this.enabled = true,
    this.ayuda,
  });

  @override
  State<CampoDictado> createState() => _CampoDictadoState();
}

class _CampoDictadoState extends State<CampoDictado> {
  bool _escuchando = false;
  String _base = '';

  @override
  void initState() {
    super.initState();
    if (_vozDisponible == null) {
      _voz
          .initialize(onStatus: (_) {}, onError: (_) {})
          .then((ok) {
            _vozDisponible = ok;
            if (mounted) setState(() {});
          })
          .catchError((_) {
            _vozDisponible = false;
          });
    }
  }

  @override
  void dispose() {
    if (_escuchando) _voz.stop();
    super.dispose();
  }

  Future<void> _alternar() async {
    if (_escuchando) {
      await _voz.stop();
      setState(() => _escuchando = false);
      return;
    }
    HapticFeedback.mediumImpact();
    _base = widget.controller.text.trim();
    setState(() => _escuchando = true);
    await _voz.listen(
      listenOptions: SpeechListenOptions(
        localeId: 'es_EC',
        partialResults: true,
        pauseFor: const Duration(seconds: 4),
        listenFor: const Duration(minutes: 2),
      ),
      onResult: (r) {
        final dicho = r.recognizedWords;
        if (dicho.isEmpty) return;
        final texto = dicho[0].toUpperCase() + dicho.substring(1);
        widget.controller.text = _base.isEmpty ? texto : '$_base. $texto';
        widget.controller.selection = TextSelection.collapsed(
          offset: widget.controller.text.length,
        );
        if (r.finalResult && mounted) setState(() => _escuchando = false);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return TextField(
      controller: widget.controller,
      enabled: widget.enabled,
      minLines: 2,
      maxLines: 6,
      textCapitalization: TextCapitalization.sentences,
      decoration: InputDecoration(
        labelText: widget.label,
        alignLabelWithHint: true,
        helperText: _escuchando
            ? 'Escuchando… habla con normalidad'
            : widget.ayuda,
        helperStyle: TextStyle(
          color: _escuchando ? c.brandText : c.ink3,
          fontWeight: _escuchando ? FontWeight.w700 : null,
        ),
        suffixIcon: _vozDisponible == true && widget.enabled
            ? Padding(
                padding: const EdgeInsets.all(6),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 250),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: _escuchando ? c.bad : c.brandSoft,
                  ),
                  child: IconButton(
                    tooltip: _escuchando ? 'Detener dictado' : 'Dictar por voz',
                    onPressed: _alternar,
                    icon: Icon(
                      _escuchando ? Icons.stop_rounded : Icons.mic_rounded,
                      color: _escuchando ? Colors.white : c.brandText,
                    ),
                  ),
                ),
              )
            : null,
      ),
    );
  }
}
