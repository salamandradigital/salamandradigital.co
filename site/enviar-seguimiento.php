<?php
// Recibe el acceso a la herramienta "Seguimiento de clientes" (JSON desde assets/seguimiento.js).
// 1. Si existe la configuración privada del servidor, crea o actualiza el contacto en GoHighLevel
//    (LeadConnector) con la etiqueta "plantilla". Desde ahí sigue la secuencia de correos.
// 2. Envía al visitante un correo con el enlace a la herramienta y a la plantilla en Excel.
// 3. Si el contacto no pudo registrarse en GoHighLevel, avisa a Salamandra por correo para no perder el lead.
// Los clientes que el visitante registra en la herramienta NUNCA llegan aquí: viven en su navegador.
// No guarda datos en este servidor. Para frenar abusos guarda, durante una hora, una huella cifrada de la IP.
declare(strict_types=1);

const DESTINO = 'contacto@salamandradigital.co';
const HERRAMIENTA = 'https://salamandradigital.co/recursos/plantilla-seguimiento-clientes';
const EXCEL = 'https://salamandradigital.co/recursos/plantilla-seguimiento-clientes-salamandra.xlsx';
const EVALUACION = 'https://api.leadconnectorhq.com/widget/bookings/evaluacion-salamandradigital';
const POLITICA = 'https://salamandradigital.co/privacidad';
const MAX_ENVIOS = 5;          // por IP
const VENTANA = 3600;          // segundos

header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex');
function responder(int $codigo, array $datos): void { http_response_code($codigo); echo json_encode($datos); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') responder(405, ['ok' => false]);

$origen = $_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? '');
$host = preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? ''));
if ($origen !== '' && parse_url($origen, PHP_URL_HOST) !== $host) responder(403, ['ok' => false]);

$d = json_decode(file_get_contents('php://input', false, null, 0, 5000) ?: '', true);
if (!is_array($d)) responder(400, ['ok' => false]);
if (!empty($d['sitio_web'])) responder(200, ['ok' => true]); // trampa para bots

$huella = hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . __FILE__ . '|salamandra');
$archivo = sys_get_temp_dir() . '/sd_seg_' . substr($huella, 0, 32);
$ahora = time();
$marcas = is_file($archivo) ? array_filter(array_map('intval', file($archivo, FILE_IGNORE_NEW_LINES) ?: []), fn($t) => $t > $ahora - VENTANA) : [];
if (count($marcas) >= MAX_ENVIOS) responder(429, ['ok' => false]);

function txt($v, int $max): string {
  $v = is_scalar($v) ? (string)$v : '';
  $v = str_replace(["\0", "\r", "\n"], ['', ' ', ' '], strip_tags($v));
  return trim(mb_substr($v, 0, $max));
}
$nombre   = txt($d['nombre'] ?? '', 120);
$correo   = filter_var(txt($d['correo'] ?? '', 160), FILTER_VALIDATE_EMAIL);
$negocio  = txt($d['negocio'] ?? '', 120);
$whatsapp = preg_replace('/[^\d+ ]/', '', txt($d['whatsapp'] ?? '', 30));
$autoriza = ($d['autoriza'] ?? false) === true;
if ($nombre === '' || !$correo || !$autoriza) responder(400, ['ok' => false]);

$marcas[] = $ahora;
@file_put_contents($archivo, implode("\n", $marcas), LOCK_EX);

function enviar_correo(string $para, string $asunto, string $cuerpo, string $responderA): bool {
  $cab = "From: Vilma de Salamandra Digital <" . DESTINO . ">\r\nReply-To: $responderA\r\nContent-Type: text/plain; charset=UTF-8\r\n";
  return mail($para, '=?UTF-8?B?' . base64_encode($asunto) . '?=', $cuerpo, $cab);
}

// 1. GoHighLevel. Configuración fuera de la carpeta pública y del repositorio (salamandra-config.php):
//    'ghl_token'    => token de una Integración privada de la subcuenta (permiso: contacts.write)
//    'ghl_location' => ID de la subcuenta (Configuración > Perfil del negocio)
$cfgArchivo = dirname(__DIR__) . '/salamandra-config.php';
$cfg = is_file($cfgArchivo) ? (include $cfgArchivo) : [];
$enGhl = false;
if (is_array($cfg) && !empty($cfg['ghl_token']) && !empty($cfg['ghl_location']) && function_exists('curl_init')) {
  $partes = preg_split('/\s+/', $nombre, 2);
  // Teléfono en formato internacional (+57...). Un celular colombiano de 10 dígitos sin indicativo se completa con +57.
  $digitos = preg_replace('/\D/', '', $whatsapp);
  $tel = null;
  if (str_starts_with(trim($whatsapp), '+') && strlen($digitos) >= 8) $tel = '+' . $digitos;
  elseif (strlen($digitos) === 10 && $digitos[0] === '3') $tel = '+57' . $digitos;
  elseif (strlen($digitos) === 12 && str_starts_with($digitos, '57')) $tel = '+' . $digitos;
  $contacto = array_filter([
    'locationId' => (string)$cfg['ghl_location'],
    'firstName' => $partes[0] ?? $nombre,
    'lastName' => $partes[1] ?? null,
    'email' => (string)$correo,
    'phone' => $tel,
    'companyName' => $negocio !== '' ? $negocio : null,
    'source' => 'Web: Seguimiento de clientes',
    'tags' => ['plantilla', 'origen-web']
  ], fn($v) => $v !== null);
  $ghl = function (array $datos) use ($cfg): array {
    $ch = curl_init('https://services.leadconnectorhq.com/contacts/upsert');
    curl_setopt_array($ch, [
      CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($datos), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8,
      CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $cfg['ghl_token'], 'Version: 2021-07-28', 'Content-Type: application/json', 'Accept: application/json']
    ]);
    $resp = (string)curl_exec($ch);
    $codigo = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$codigo, $resp];
  };
  [$codigo, $resp] = $ghl($contacto);
  // Si falla con teléfono, reintenta sin él: el correo es lo que importa
  if (($codigo < 200 || $codigo >= 300) && isset($contacto['phone'])) {
    error_log('enviar-seguimiento: GHL rechazó con teléfono ' . $codigo . ' ' . substr($resp, 0, 300));
    unset($contacto['phone']);
    [$codigo, $resp] = $ghl($contacto);
  }
  $enGhl = $codigo >= 200 && $codigo < 300;
  if (!$enGhl) error_log('enviar-seguimiento: GHL respondió ' . $codigo . ' ' . substr($resp, 0, 300));
}

// 2. Correo al visitante con el acceso
$primer = preg_split('/\s+/', $nombre)[0];
$cuerpo = "Hola, $primer.\n\n"
  . "Aquí tienes el enlace a tu herramienta de seguimiento de clientes:\n" . HERRAMIENTA . "\n\n"
  . "Cómo sacarle provecho esta semana:\n"
  . "1. Registra a las personas que te escribieron en los últimos 15 días y todavía no compran.\n"
  . "2. Cada mañana abre \"Hoy te toca\" y envía esos mensajes. Son 10 minutos.\n"
  . "3. Cada viernes descarga la copia de seguridad: tus clientes viven en tu navegador, no en nuestros servidores.\n\n"
  . "Si prefieres trabajar en hoja de cálculo, aquí está la plantilla en Excel:\n" . EXCEL . "\n\n"
  . "Y si el seguimiento se te acumula aunque tengas los mensajes, el problema ya no está en el mensaje: está en el sistema. "
  . "Para eso es la evaluación gratuita de 30 minutos: " . EVALUACION . "\n\n"
  . "Vilma Fajardo\nSalamandra Digital · El sistema que hace que tu negocio funcione\n\n"
  . "Recibes este correo porque pediste la herramienta en salamandradigital.co. Si no quieres recibir más correos, responde a este mensaje "
  . "y te sacamos de la lista. Política de tratamiento de datos: " . POLITICA . "\n";
$okCopia = enviar_correo((string)$correo, 'Tu herramienta de seguimiento de clientes', $cuerpo, DESTINO);

// 3. Respaldo: si no quedó en GoHighLevel, que el lead no se pierda
if (!$enGhl) {
  $interno = "Nuevo acceso a la herramienta de seguimiento (no quedó registrado en GoHighLevel: agrégalo a mano)\n\n"
    . "Nombre: $nombre\nCorreo: $correo\nWhatsApp: " . ($whatsapp ?: '-') . "\nNegocio: " . ($negocio ?: '-') . "\n"
    . "Autoriza el tratamiento de datos: sí\nFecha: " . date('Y-m-d H:i') . "\nEtiqueta: plantilla\n";
  enviar_correo(DESTINO, 'Nuevo lead (herramienta de seguimiento): ' . ($negocio ?: $nombre), $interno, (string)$correo);
}

responder(200, ['ok' => true, 'correo' => $okCopia]);
