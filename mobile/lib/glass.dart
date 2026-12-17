import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'theme.dart';

/// Lenguaje visual "liquid glass": vidrio esmerilado sobre un fondo vivo.
/// El desenfoque real (BackdropFilter) se usa en barras, hojas y tarjetas
/// destacadas; las listas largas usan vidrio "ligero" sin desenfoque para
/// que el scroll siga fluido en teléfonos modestos.

bool _oscuro(BuildContext context) =>
    Theme.of(context).brightness == Brightness.dark;

/// Fondo de toda la app: manchas de color suaves que el vidrio deja entrever.
class FondoVivo extends StatelessWidget {
  final Widget child;
  const FondoVivo({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final oscuro = _oscuro(context);
    Widget mancha(Alignment a, Color color, double tam) => Align(
      alignment: a,
      child: IgnorePointer(
        child: Container(
          width: tam,
          height: tam,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: RadialGradient(
              colors: [
                color.withValues(alpha: oscuro ? 0.28 : 0.22),
                color.withValues(alpha: 0),
              ],
            ),
          ),
        ),
      ),
    );
    return ColoredBox(
      color: c.canvas,
      child: Stack(
        fit: StackFit.expand,
        children: [
          mancha(const Alignment(-1.3, -1.1), c.brand, 420),
          mancha(const Alignment(1.4, -0.2), const Color(0xFF3B82F6), 360),
          mancha(const Alignment(-0.9, 1.2), const Color(0xFFE8A317), 380),
          child,
        ],
      ),
    );
  }
}

/// Superficie de vidrio. [desenfoque] activa el BackdropFilter real.
class Vidrio extends StatelessWidget {
  final Widget child;
  final BorderRadius radio;
  final EdgeInsetsGeometry? padding;
  final bool desenfoque;
  final double opacidad;
  final Color? tinte;
  final List<BoxShadow>? sombra;

  const Vidrio({
    super.key,
    required this.child,
    this.radio = const BorderRadius.all(Radius.circular(22)),
    this.padding,
    this.desenfoque = true,
    this.opacidad = 0.62,
    this.tinte,
    this.sombra,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final oscuro = _oscuro(context);
    final base = tinte ?? c.surface;
    final caja = Container(
      padding: padding,
      decoration: BoxDecoration(
        borderRadius: radio,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            base.withValues(
              alpha: desenfoque ? opacidad : (oscuro ? 0.86 : 0.82),
            ),
            base.withValues(
              alpha: desenfoque ? opacidad * 0.72 : (oscuro ? 0.78 : 0.7),
            ),
          ],
        ),
        // Brillo del borde: la luz "entra" por arriba a la izquierda.
        border: Border.all(
          color: Colors.white.withValues(alpha: oscuro ? 0.10 : 0.65),
          width: 1,
        ),
        boxShadow:
            sombra ??
            [
              BoxShadow(
                color: Colors.black.withValues(alpha: oscuro ? 0.35 : 0.07),
                blurRadius: 24,
                offset: const Offset(0, 10),
              ),
            ],
      ),
      child: child,
    );
    if (!desenfoque) return caja;
    return ClipRRect(
      borderRadius: radio,
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: caja,
      ),
    );
  }
}

/// Encoge un poco al presionar y rebota al soltar, como en iOS.
class Rebote extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final double escala;
  const Rebote({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.escala = 0.965,
  });

  @override
  State<Rebote> createState() => _ReboteState();
}

class _ReboteState extends State<Rebote> {
  bool _presionado = false;

  @override
  Widget build(BuildContext context) {
    final activo = widget.onTap != null || widget.onLongPress != null;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: activo ? (_) => setState(() => _presionado = true) : null,
      onTapUp: activo ? (_) => setState(() => _presionado = false) : null,
      onTapCancel: activo ? () => setState(() => _presionado = false) : null,
      onTap: widget.onTap == null
          ? null
          : () {
              HapticFeedback.selectionClick();
              widget.onTap!();
            },
      onLongPress: widget.onLongPress,
      child: AnimatedScale(
        scale: _presionado ? widget.escala : 1,
        duration: Duration(milliseconds: _presionado ? 90 : 260),
        curve: _presionado ? Curves.easeOut : Curves.elasticOut,
        child: widget.child,
      ),
    );
  }
}

class DestinoBarra {
  final IconData icono;
  final IconData iconoActivo;
  final String label;
  final int insignia;
  const DestinoBarra(
    this.icono,
    this.iconoActivo,
    this.label, {
    this.insignia = 0,
  });
}

/// Barra de pestañas flotante en cápsula, con una burbuja que se desliza
/// hasta la pestaña elegida, y un botón redondo aparte para la acción principal.
class BarraFlotante extends StatelessWidget {
  final List<DestinoBarra> destinos;
  final int indice;
  final ValueChanged<int> onCambio;
  final IconData iconoAccion;
  final String etiquetaAccion;
  final VoidCallback onAccion;

  const BarraFlotante({
    super.key,
    required this.destinos,
    required this.indice,
    required this.onCambio,
    required this.iconoAccion,
    required this.etiquetaAccion,
    required this.onAccion,
  });

  static const alto = 64.0;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final abajo = MediaQuery.paddingOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(14, 0, 14, abajo > 0 ? abajo : 14),
      child: Row(
        children: [
          Expanded(
            child: Vidrio(
              radio: BorderRadius.circular(alto / 2),
              opacidad: 0.55,
              padding: const EdgeInsets.all(5),
              child: SizedBox(
                height: alto - 10,
                child: LayoutBuilder(
                  builder: (context, caja) {
                    final ancho = caja.maxWidth / destinos.length;
                    return Stack(
                      children: [
                        AnimatedPositioned(
                          duration: const Duration(milliseconds: 420),
                          curve: Curves.easeOutBack,
                          left: ancho * indice,
                          top: 0,
                          bottom: 0,
                          width: ancho,
                          child: Container(
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(alto),
                              color: c.brand.withValues(alpha: 0.16),
                              border: Border.all(
                                color: c.brand.withValues(alpha: 0.22),
                              ),
                            ),
                          ),
                        ),
                        Row(
                          children: [
                            for (var i = 0; i < destinos.length; i++)
                              Expanded(
                                child: Semantics(
                                  selected: i == indice,
                                  button: true,
                                  label: destinos[i].label,
                                  child: GestureDetector(
                                    behavior: HitTestBehavior.opaque,
                                    onTap: () {
                                      if (i != indice) {
                                        HapticFeedback.selectionClick();
                                      }
                                      onCambio(i);
                                    },
                                    child: _ItemBarra(
                                      destino: destinos[i],
                                      activo: i == indice,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    );
                  },
                ),
              ),
            ),
          ),
          const SizedBox(width: 10),
          Semantics(
            button: true,
            label: etiquetaAccion,
            child: Rebote(
              onTap: onAccion,
              escala: 0.9,
              child: Container(
                width: alto,
                height: alto,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [Color.lerp(c.brand, Colors.white, 0.18)!, c.brand],
                  ),
                  border: Border.all(
                    color: Colors.white.withValues(alpha: 0.35),
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: c.brand.withValues(alpha: 0.45),
                      blurRadius: 20,
                      offset: const Offset(0, 8),
                    ),
                  ],
                ),
                child: Icon(iconoAccion, color: c.brandInk, size: 28),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ItemBarra extends StatelessWidget {
  final DestinoBarra destino;
  final bool activo;
  const _ItemBarra({required this.destino, required this.activo});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final color = activo ? c.brandText : c.ink2;
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Badge(
          isLabelVisible: destino.insignia > 0,
          label: Text('${destino.insignia}'),
          child: AnimatedScale(
            scale: activo ? 1.12 : 1,
            duration: const Duration(milliseconds: 300),
            curve: Curves.easeOutBack,
            child: Icon(
              activo ? destino.iconoActivo : destino.icono,
              color: color,
              size: 23,
            ),
          ),
        ),
        const SizedBox(height: 2),
        Text(
          destino.label,
          maxLines: 1,
          overflow: TextOverflow.fade,
          softWrap: false,
          style: TextStyle(
            fontSize: 11.5,
            fontWeight: activo ? FontWeight.w700 : FontWeight.w600,
            color: color,
          ),
        ),
      ],
    );
  }
}

/// Encabezado con título grande que se convierte en barra de vidrio con
/// título pequeño al hacer scroll (como las apps de iOS).
class TituloGrande extends StatelessWidget {
  final String titulo;
  final String? subtitulo;
  final List<Widget> acciones;
  final Widget? inferior;
  final double altoInferior;
  final bool atras;

  const TituloGrande({
    super.key,
    required this.titulo,
    this.subtitulo,
    this.acciones = const [],
    this.inferior,
    this.altoInferior = 0,
    this.atras = false,
  });

  @override
  Widget build(BuildContext context) {
    final arriba = MediaQuery.paddingOf(context).top;
    return SliverPersistentHeader(
      pinned: true,
      delegate: _TituloDelegate(
        titulo: titulo,
        subtitulo: subtitulo,
        acciones: acciones,
        inferior: inferior,
        altoInferior: altoInferior,
        arriba: arriba,
        atras: atras,
      ),
    );
  }
}

class _TituloDelegate extends SliverPersistentHeaderDelegate {
  final String titulo;
  final String? subtitulo;
  final List<Widget> acciones;
  final Widget? inferior;
  final double altoInferior;
  final double arriba;
  final bool atras;

  _TituloDelegate({
    required this.titulo,
    required this.subtitulo,
    required this.acciones,
    required this.inferior,
    required this.altoInferior,
    required this.arriba,
    required this.atras,
  });

  static const _barra = 52.0;
  double get _grande => subtitulo == null ? 58 : 80;

  @override
  double get minExtent => arriba + _barra + altoInferior;
  @override
  double get maxExtent => arriba + _barra + _grande + altoInferior;

  @override
  Widget build(
    BuildContext context,
    double shrinkOffset,
    bool overlapsContent,
  ) {
    final c = context.c;
    final t = (shrinkOffset / (maxExtent - minExtent)).clamp(0.0, 1.0);
    final fondo = ClipRect(
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 24 * t, sigmaY: 24 * t),
        child: Container(
          decoration: BoxDecoration(
            color: c.canvas.withValues(alpha: 0.72 * t),
            border: Border(
              bottom: BorderSide(color: c.line.withValues(alpha: t)),
            ),
          ),
        ),
      ),
    );
    return Stack(
      fit: StackFit.expand,
      children: [
        fondo,
        Positioned(
          top: arriba,
          left: 4,
          right: 8,
          height: _barra,
          child: Row(
            children: [
              if (atras)
                IconButton(
                  onPressed: () => Navigator.of(context).maybePop(),
                  icon: Icon(
                    Icons.arrow_back_ios_new_rounded,
                    color: c.brandText,
                    size: 20,
                  ),
                  tooltip: 'Atrás',
                )
              else
                const SizedBox(width: 12),
              Expanded(
                child: Opacity(
                  opacity: t,
                  child: Text(
                    titulo,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: atras ? TextAlign.center : TextAlign.start,
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w700,
                      color: c.ink,
                    ),
                  ),
                ),
              ),
              ...acciones,
            ],
          ),
        ),
        Positioned(
          left: 18,
          right: 18,
          top: arriba + _barra - 6 - shrinkOffset * 0.6,
          child: Opacity(
            opacity: (1 - t * 1.6).clamp(0.0, 1.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  titulo,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: displayStyle(context, size: 38),
                ),
                if (subtitulo != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      subtitulo!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: c.ink3, fontSize: 15),
                    ),
                  ),
              ],
            ),
          ),
        ),
        if (inferior != null)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: altoInferior,
            child: inferior!,
          ),
      ],
    );
  }

  @override
  bool shouldRebuild(covariant _TituloDelegate old) =>
      old.titulo != titulo ||
      old.subtitulo != subtitulo ||
      old.acciones != acciones ||
      old.arriba != arriba ||
      old.inferior != inferior;
}

/// Botón redondo de vidrio para las acciones de la barra de título.
class BotonVidrio extends StatelessWidget {
  final IconData icono;
  final String tooltip;
  final VoidCallback onTap;
  final int insignia;
  const BotonVidrio({
    super.key,
    required this.icono,
    required this.tooltip,
    required this.onTap,
    this.insignia = 0,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(left: 6),
      child: Tooltip(
        message: tooltip,
        child: Rebote(
          onTap: onTap,
          escala: 0.88,
          child: Vidrio(
            radio: BorderRadius.circular(20),
            desenfoque: false,
            child: SizedBox(
              width: 40,
              height: 40,
              child: Badge(
                isLabelVisible: insignia > 0,
                label: Text(insignia > 9 ? '9+' : '$insignia'),
                offset: const Offset(2, -2),
                child: Center(child: Icon(icono, size: 21, color: c.ink)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Hoja inferior de vidrio con asa, para acciones y formularios.
Future<T?> mostrarHojaVidrio<T>(
  BuildContext context, {
  required Widget Function(BuildContext) builder,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    barrierColor: Colors.black.withValues(alpha: 0.35),
    builder: (ctx) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(ctx).bottom),
      child: Vidrio(
        radio: const BorderRadius.vertical(top: Radius.circular(30)),
        opacidad: 0.86,
        child: SafeArea(
          top: false,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                margin: const EdgeInsets.only(top: 10, bottom: 4),
                width: 40,
                height: 5,
                decoration: BoxDecoration(
                  color: ctx.c.lineStrong,
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
              Flexible(child: builder(ctx)),
            ],
          ),
        ),
      ),
    ),
  );
}

/// Aviso flotante de vidrio (reemplaza al SnackBar plano).
void avisar(
  BuildContext context,
  String texto, {
  bool error = false,
  String? accion,
  VoidCallback? onAccion,
}) {
  final c = context.c;
  HapticFeedback.lightImpact();
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        backgroundColor: Colors.transparent,
        elevation: 0,
        padding: EdgeInsets.zero,
        margin: const EdgeInsets.fromLTRB(14, 0, 14, 90),
        duration: Duration(seconds: accion != null ? 6 : 3),
        content: Vidrio(
          tinte: c.ink,
          opacidad: 0.88,
          radio: BorderRadius.circular(18),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              Icon(
                error
                    ? Icons.error_outline_rounded
                    : Icons.check_circle_rounded,
                color: error ? c.bad : c.ok,
                size: 20,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  texto,
                  style: TextStyle(
                    color: c.canvas,
                    fontSize: 15,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              if (accion != null)
                TextButton(
                  onPressed: () {
                    ScaffoldMessenger.of(context).hideCurrentSnackBar();
                    onAccion?.call();
                  },
                  child: Text(
                    accion,
                    style: TextStyle(
                      color: c.brand,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
}
