import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// URL del backend. En producción se pasa con `--dart-define=API_URL=...`.
/// 10.0.2.2 es el alias del emulador Android hacia el localhost de la PC.
String get kApiBaseUrl {
  const envUrl = String.fromEnvironment('API_URL');
  if (envUrl.isNotEmpty) return envUrl;
  // Una versión de publicación sin servidor configurado no debe salir nunca.
  if (kReleaseMode) {
    throw StateError(
      'Compila con --dart-define=API_URL=https://api.tudominio.com',
    );
  }
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.0.2.2:8010';
  }
  return 'http://localhost:8010';
}

/// Se llama cuando el servidor rechaza el token (vencido o sesión cerrada).
VoidCallback? alExpirarSesion;

class ApiException implements Exception {
  final int status;
  final String message;
  ApiException(this.status, this.message);
  @override
  String toString() => message;
}

/// El cambio no se pudo enviar por falta de señal y quedó en cola.
class EnCola implements Exception {
  @override
  String toString() =>
      'Sin señal: el cambio se enviará solo cuando vuelva la conexión.';
}

/// Estado de la conexión para mostrar el aviso discreto de "sin señal".
class EstadoRed {
  final bool enLinea;
  final int pendientes;
  const EstadoRed(this.enLinea, this.pendientes);
}

final estadoRed = ValueNotifier(const EstadoRed(true, 0));

/// Mensaje legible para mostrar a la persona, sea cual sea el error.
String mensajeError(Object e, String porDefecto) {
  if (e is EnCola) return e.toString();
  if (e is ApiException) return e.message;
  if (e is http.ClientException) {
    return 'Sin conexión con el servidor. Revisa el wifi o los datos.';
  }
  return porDefecto;
}

class ApiClient {
  Future<Map<String, String>> _headers({bool json = true}) async {
    final prefs = await SharedPreferences.getInstance();
    final token = prefs.getString('token');
    return {
      if (json) 'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  dynamic _decode(http.Response res) {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      if (res.body.isEmpty) return null;
      return jsonDecode(utf8.decode(res.bodyBytes));
    }
    String detail = res.reasonPhrase ?? 'Error';
    try {
      final body = jsonDecode(utf8.decode(res.bodyBytes));
      final d = body['detail'];
      if (d is String) {
        detail = d;
      } else if (d is List && d.isNotEmpty && d.first is Map) {
        // Errores de validación: se muestra el primero, sin el prefijo técnico.
        detail = (d.first['msg'] ?? detail).toString().replaceFirst(
          'Value error, ',
          '',
        );
      }
    } catch (_) {}
    if (res.statusCode == 401 &&
        !res.request!.url.path.endsWith('/api/auth/login')) {
      alExpirarSesion?.call();
    }
    throw ApiException(res.statusCode, detail);
  }

  Uri _uri(String path) => Uri.parse('$kApiBaseUrl$path');

  static const _claveCola = 'cola_envios';
  static const _tiempo = Duration(seconds: 15);

  Future<void> _marcarRed(bool enLinea) async {
    final prefs = await SharedPreferences.getInstance();
    final n = prefs.getStringList(_claveCola)?.length ?? 0;
    if (estadoRed.value.enLinea != enLinea || estadoRed.value.pendientes != n) {
      estadoRed.value = EstadoRed(enLinea, n);
    }
  }

  bool _esFallaDeRed(Object e) =>
      e is http.ClientException || e is TimeoutException;

  /// GET con respaldo: la última respuesta buena se guarda y se usa sin señal.
  Future<dynamic> get(String path) async {
    final prefs = await SharedPreferences.getInstance();
    try {
      final res = await http
          .get(_uri(path), headers: await _headers())
          .timeout(_tiempo);
      final datos = _decode(res);
      await prefs.setString('cache:$path', utf8.decode(res.bodyBytes));
      unawaited(_marcarRed(true));
      return datos;
    } catch (e) {
      if (!_esFallaDeRed(e)) rethrow;
      unawaited(_marcarRed(false));
      final guardado = prefs.getString('cache:$path');
      if (guardado != null) return jsonDecode(guardado);
      rethrow;
    }
  }

  Future<dynamic> post(String path, [Map<String, dynamic>? body]) async {
    final res = await http
        .post(
          _uri(path),
          headers: await _headers(),
          body: body != null ? jsonEncode(body) : null,
        )
        .timeout(_tiempo);
    unawaited(_marcarRed(true));
    return _decode(res);
  }

  /// PATCH. Con [encolar], si no hay señal el cambio se guarda y se reenvía después.
  Future<dynamic> patch(
    String path, [
    Map<String, dynamic>? body,
    bool encolar = false,
  ]) async {
    try {
      final res = await http
          .patch(
            _uri(path),
            headers: await _headers(),
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(_tiempo);
      unawaited(_marcarRed(true));
      return _decode(res);
    } catch (e) {
      if (!encolar || !_esFallaDeRed(e)) rethrow;
      final prefs = await SharedPreferences.getInstance();
      final cola = prefs.getStringList(_claveCola) ?? [];
      cola.add(jsonEncode({'metodo': 'PATCH', 'path': path, 'body': body}));
      await prefs.setStringList(_claveCola, cola);
      await _marcarRed(false);
      throw EnCola();
    }
  }

  bool _sincronizando = false;

  /// Reenvía en orden los cambios que quedaron en cola. Se detiene en el primer fallo de red.
  Future<int> sincronizar() async {
    if (_sincronizando) return 0;
    _sincronizando = true;
    var enviados = 0;
    try {
      final prefs = await SharedPreferences.getInstance();
      final cola = prefs.getStringList(_claveCola) ?? [];
      while (cola.isNotEmpty) {
        final item = jsonDecode(cola.first) as Map<String, dynamic>;
        try {
          final res = await http
              .patch(
                _uri(item['path']),
                headers: await _headers(),
                body: item['body'] != null ? jsonEncode(item['body']) : null,
              )
              .timeout(_tiempo);
          // Un rechazo del servidor (4xx) no se reintenta: el dato ya no aplica.
          if (res.statusCode >= 500) break;
        } catch (e) {
          if (_esFallaDeRed(e)) break;
        }
        cola.removeAt(0);
        enviados++;
        await prefs.setStringList(_claveCola, cola);
      }
      await _marcarRed(
        cola.isEmpty || enviados > 0 ? true : estadoRed.value.enLinea,
      );
    } finally {
      _sincronizando = false;
    }
    return enviados;
  }

  /// Sube un archivo cualquiera (p. ej. una firma) como multipart.
  Future<dynamic> postArchivo(
    String path,
    Uint8List bytes, {
    required String campo,
    String nombre = 'archivo.png',
    Map<String, String> campos = const {},
  }) async {
    final request = http.MultipartRequest('POST', _uri(path));
    request.headers.addAll(await _headers(json: false));
    request.fields.addAll(campos);
    request.files.add(
      http.MultipartFile.fromBytes(campo, bytes, filename: nombre),
    );
    return _decode(await http.Response.fromStream(await request.send()));
  }

  /// Sube una foto como multipart. Recibe bytes para funcionar igual en
  /// Android, iOS y web.
  Future<dynamic> postFoto(
    String path,
    Uint8List bytes, {
    Map<String, String> campos = const {},
  }) async {
    final request = http.MultipartRequest('POST', _uri(path));
    request.headers.addAll(await _headers(json: false));
    request.fields.addAll(campos);
    request.files.add(
      http.MultipartFile.fromBytes('foto', bytes, filename: 'foto.jpg'),
    );
    return _decode(await http.Response.fromStream(await request.send()));
  }
}

final apiClient = ApiClient();
