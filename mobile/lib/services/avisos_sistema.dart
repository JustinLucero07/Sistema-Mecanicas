import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api_client.dart';

/// Muestra en la barra del teléfono los avisos nuevos del taller
/// ("Te asignaron ABC-1234", "El cliente aprobó…").
///
/// Se consulta cada pocos segundos mientras la app está abierta o en segundo
/// plano. Para recibirlos con la app cerrada hace falta Firebase Cloud
/// Messaging (ver docs/ROADMAP.md).
class AvisosSistema {
  AvisosSistema._();
  static final instancia = AvisosSistema._();

  final _plugin = FlutterLocalNotificationsPlugin();
  bool _listo = false;

  Future<void> iniciar() async {
    if (_listo || kIsWeb) return;
    try {
      await _plugin.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
          iOS: DarwinInitializationSettings(),
          linux: LinuxInitializationSettings(defaultActionName: 'Abrir'),
        ),
      );
      // Android 13+ pide permiso explícito para mostrar notificaciones.
      await _plugin
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >()
          ?.requestNotificationsPermission();
      _listo = true;
    } catch (_) {
      // Plataforma sin soporte: los avisos siguen en la campana de la app.
    }
  }

  /// Revisa la bandeja y muestra solo los avisos que aún no se mostraron.
  Future<int> revisar() async {
    try {
      final bandeja = await apiClient.get('/api/notificaciones');
      final prefs = await SharedPreferences.getInstance();
      final ultimo = prefs.getInt('ultimo_aviso_mostrado');
      final items = (bandeja['items'] as List).cast<Map<String, dynamic>>();
      final maxId = items.fold<int>(
        0,
        (m, n) => (n['id'] as int) > m ? n['id'] as int : m,
      );
      // La primera vez solo se toma referencia: no se muestran avisos viejos.
      if (ultimo != null && _listo) {
        for (final n in items.reversed) {
          if ((n['id'] as int) > ultimo && n['leida_en'] == null) {
            await _plugin.show(
              id: n['id'] as int,
              title: n['titulo'] as String,
              body: n['mensaje'] as String?,
              notificationDetails: const NotificationDetails(
                android: AndroidNotificationDetails(
                  'avisos_taller',
                  'Avisos del taller',
                  channelDescription:
                      'Asignaciones, aprobaciones de clientes y autos listos',
                  importance: Importance.high,
                  priority: Priority.high,
                ),
                iOS: DarwinNotificationDetails(),
              ),
              payload: n['enlace'] as String?,
            );
          }
        }
      }
      if (maxId > 0) await prefs.setInt('ultimo_aviso_mostrado', maxId);
      return bandeja['sin_leer'] as int? ?? 0;
    } catch (_) {
      return 0;
    }
  }
}
