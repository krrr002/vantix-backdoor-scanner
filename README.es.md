# Vantix Backdoor Scanner

[English](README.md) · **Español**

Un escáner gratuito y de código abierto para servidores FiveM que busca puertas traseras y otros problemas de seguridad en los scripts que tienes instalados. Te dice, con palabras normales, qué es peligroso, dónde está y cómo arreglarlo. No hace falta saber programar para usarlo.

Funciona en cualquier servidor: ESX, QBCore, Qbox, vRP, tu propio framework o ninguno. No tiene dependencias y no necesita base de datos.

[![Ver el vídeo](docs/video.jpg)](https://www.youtube.com/watch?v=PzfwjC6_yMg)

[Ver el vídeo en YouTube](https://www.youtube.com/watch?v=PzfwjC6_yMg)

![El informe: nota general, qué ha cambiado desde el último escaneo y todos los avisos](docs/es/report.png)

| | |
|:-:|:-:|
| ![Un aviso: qué pasa, cómo arreglarlo y la línea de código](docs/es/report-detail.png) | ![La consola](docs/es/console.png) |
| ![El panel dentro del juego](docs/es/panel.png) | ![Un recurso en el panel, con un aviso ignorado a propósito](docs/es/panel-detail.png) |

## Qué busca

- **Puertas traseras**: código que se descarga de internet y se ejecuta, código montado sobre la marcha, texto oculto o codificado, comandos del sistema, scripts que escriben dentro de otros recursos, archivos que se hacen pasar por otra cosa, datos enviados a direcciones que nadie conoce.
- **Eventos del servidor sin proteger**: eventos que cualquier jugador puede lanzar para darse dinero, objetos o permisos, comandos sin comprobación de permisos, consultas a la base de datos montadas uniendo texto.
- **Datos expuestos**: webhooks, tokens, contraseñas y claves en archivos que se descarga cada jugador, y ajustes sensibles que leen los scripts.
- **Configuración del servidor**: permisos peligrosos en `server.cfg`, recursos que arranca y no existen, recursos duplicados.
- **Rendimiento**: bucles que nunca esperan o que se repiten en cada fotograma sin necesitarlo. Son estimaciones hechas leyendo el código, no medidas reales.
- **Mantenimiento**: manifiestos antiguos, funciones obsoletas, dependencias que faltan.

Cada aviso tiene una gravedad (crítica, alta, media, baja) y, aparte, lo seguro que está el escáner (seguro, probable, revisar). También el archivo, la línea, el trozo de código, una explicación y el arreglo.

Los recursos protegidos con Asset Escrow salen como **No analizable**. Su código está cifrado y nadie puede revisarlo: quedan fuera de la nota y nunca cuentan como seguros.

Un recurso sin avisos dice **No se han encontrado problemas conocidos**. Es lo único que una herramienta así puede decir con honradez.

## Instalación

Hay dos maneras de usarlo. Las dos llevan menos de dos minutos y puedes usar ambas.

### Desde la consola

Es el análisis completo: también revisa `server.cfg` y se puede hacer con el servidor apagado. Necesitas [Node.js](https://nodejs.org) 16 o posterior en el equipo.

1. Descarga la [última versión](https://github.com/krrr002/vantix-backdoor-scanner/releases/latest) y descomprímela donde quieras. No tiene que estar dentro del servidor.
2. Abre una terminal en esa carpeta y dale la carpeta `resources` de tu servidor:

   ```
   node scan.js C:\servidor\resources --html informe.html
   ```

3. Lee el resumen en la terminal y abre `informe.html` en el navegador.

No hay nada que instalar: ni `npm install` ni compilar.

### Dentro del servidor

Añade el comando `/vscan` y un panel dentro del juego. Lo ejecuta el propio FXServer, así que aquí no hace falta Node.js.

1. Descarga la [última versión](https://github.com/krrr002/vantix-backdoor-scanner/releases/latest), descomprime la carpeta dentro de `resources` y llámala `vantix-backdoor-scanner`.
2. Añade estas líneas a `server.cfg`:

   ```
   ensure vantix-backdoor-scanner
   add_ace group.admin vantix.scanner allow
   add_ace group.admin vantix.scanner.manage allow
   ```

   El primer permiso deja a tus administradores abrir el panel y analizar. El segundo les deja ignorar avisos; no lo pongas si eso solo lo vas a hacer tú. Sin estas líneas nadie puede usar el comando, tenga el rango que tenga en tu framework.
3. Reinicia el servidor.

Después:

- `/vscan` dentro del juego abre el panel. `/vscan nombre` analiza un solo recurso.
- `vscan` en la consola del servidor lo analiza todo, escribe el resumen y guarda un informe HTML en `vantix-backdoor-scanner/reports/`.

El análisis dentro de un servidor encendido se hace a trozos pequeños para que los jugadores no lo noten, y el informe dice cuánto duró la pausa más larga.

Lo que no cubre el análisis dentro del servidor: FXServer no deja que un recurso lea `server.cfg`, así que las comprobaciones de configuración solo se hacen desde la consola. La cuarentena también es solo de consola.

## Cómo leer los resultados

| Gravedad | Qué significa |
|---|---|
| Crítica | Alguien puede hacerse con el servidor o con sus datos. Míralo hoy. |
| Alta | Un agujero real o un secreto filtrado. |
| Media | Arriesgado o que conviene saber, según el resto del script. |
| Baja | Mantenimiento y cosas pequeñas. |

| Confianza | Qué significa |
|---|---|
| Seguro | El escáner ve el problema entero. |
| Probable | Casi seguro que es un problema; una parte pequeña no se ha podido confirmar. |
| Revisar | Parece un problema, pero hay scripts legítimos que hacen lo mismo. Tiene que mirarlo una persona. |

Los secretos salen siempre tapados en la consola, los informes, el panel y Discord: `https://discord.com/api/webhooks/1182…/kP3x…Qm7a`. El código se muestra como texto: nunca se ejecuta ni se interpreta.

### Cómo se calcula la nota

Cada recurso empieza en 100 y pierde puntos por cada aviso.

| Gravedad | Puntos |
|---|---|
| Crítica | 40 |
| Alta | 20 |
| Media | 8 |
| Baja | 2 |

| Confianza | Multiplicador |
|---|---|
| Seguro | ×1 |
| Probable | ×0,7 |
| Revisar | ×0,35 |

Tres reglas más:

1. Los avisos críticos y altos se suman por un lado; los medios y bajos, por otro.
2. En cada uno de esos dos grupos, ordenados de más a menos puntos, los tres primeros cuentan enteros, el cuarto cuenta la mitad, el quinto un tercio, el sexto un cuarto y así sucesivamente. Cincuenta copias del mismo fallo no pesan cincuenta veces más.
3. Los puntos de los avisos medios y bajos se dividen por el tamaño del recurso: líneas de código ÷ 1000, nunca menos de 1 ni más de 5. Un recurso grande no sale peor solo por ser grande. Los puntos críticos y altos no se dividen nunca.

La nota es 100 menos los dos totales, redondeada, y nunca baja de 0.

**Un ejemplo.** Un recurso con 2500 líneas de código y siete avisos:

| Aviso | Puntos |
|---|---|
| Crítica, seguro | 40 × 1 = 40 |
| Alta, probable | 20 × 0,7 = 14 |
| Alta, probable | 20 × 0,7 = 14 |
| Alta, revisar | 20 × 0,35 = 7 |
| Media, probable | 8 × 0,7 = 5,6 |
| Media, revisar | 8 × 0,35 = 2,8 |
| Baja, seguro | 2 × 1 = 2 |

- Críticos y altos: 40 + 14 + 14 enteros, y el cuarto a la mitad, 7 ÷ 2 = 3,5. Total 71,5.
- Medios y bajos: 5,6 + 2,8 + 2 = 10,4. El recurso tiene 2500 líneas, así que se divide entre 2,5: 4,16.
- Nota: 100 − 71,5 − 4,16 = 24,34, que se muestra como **24**.

La **nota general** es la media simple de todos los recursos que se han podido analizar. Un recurso malo no puede hundirla él solo: tres recursos con 100 y uno con 57 dan 89. Por eso mira siempre también la nota más baja y los avisos críticos, no solo el número grande.

Junto a la nota y la fecha, cada informe enseña la versión del escáner y la del catálogo de reglas, para poder comparar dos informes sabiendo si usaron las mismas reglas.

## Cambios entre escaneos

El escáner recuerda el último análisis completo de cada servidor, y el siguiente empieza diciéndote qué es distinto: recursos nuevos y quitados, archivos modificados, avisos nuevos, avisos que ya no están y cómo se ha movido cada nota. Desde la consola vigila también la lista de administradores de txAdmin y avisa cuando alguien se añade o cambia.

Lo que guarda son nombres, huellas de archivos y notas, en su propia carpeta `data/`. Ni código ni secretos. La consola y el servidor llevan cada uno su memoria. `--no-history` se salta todo esto en un análisis.

Si el catálogo de reglas ha cambiado entre dos análisis, los avisos no se comparan uno a uno, porque «nuevo» no significaría nada.

## Ignorar un aviso

Cuando has mirado un aviso y has decidido que está bien, puedes ignorarlo, siempre con un motivo. En el panel, con **Ignorar** junto al aviso. Desde la consola, con el código que sale al lado de cada aviso:

```
node scan.js C:\servidor\resources --suppress 669a3ef70135 --reason "Nuestro actualizador, revisado"
```

- Un aviso ignorado no cuenta para la nota, pero nunca desaparece: todos los informes lo listan con el motivo, quién lo ignoró y cuándo.
- Sigue ignorado si se añaden líneas por encima. Vuelve solo si cambia el código que señala, o si la misma regla encuentra algo más en ese archivo.
- `--suppressed` los lista y `--unsuppress <id>` vuelve a mostrar uno.

## Cuarentena

La cuarentena saca un recurso del servidor para que no pueda arrancar. No borra nada.

```
node scan.js C:\servidor\resources --quarantine updater
```

Te enseña adónde irá el recurso y te pide que escribas su nombre para confirmar. Si el servidor está encendido y el recurso arrancado, se niega y te dice que lo pares antes. Al terminar lista las líneas de tu configuración que todavía intentan arrancarlo; las borras tú, porque el escáner nunca edita tus archivos.

`--quarantined` lista lo que hay, y `--restore updater` devuelve un recurso a su sitio, comprobando antes que nadie ha tocado los archivos. La copia de la cuarentena se queda como copia de seguridad.

Por defecto la carpeta es `vantix-quarantine`, al lado de `resources`.

## Resumen en Discord

Apagado por defecto. Para recibir un resumen corto en un canal de Discord después de cada análisis, copia `config.example.json` como `config.json` y pon:

```json
"webhook": { "enabled": true, "url": "https://discord.com/api/webhooks/..." }
```

El mensaje lleva la nota, el número de avisos por gravedad, los nombres de los recursos que necesitan atención y lo que ha cambiado. Nunca incluye código ni secretos. Solo se aceptan direcciones de webhook de Discord. Es lo único que el escáner envía a internet.

## Opciones de la consola

| Opción | Qué hace |
|---|---|
| `--only <nombre>` | Analiza un solo recurso |
| `--ignore <nombres>` | Se salta estos recursos (separados por comas, admite `*`) |
| `--lang <código>` | Idioma |
| `--html <archivo>` | Guarda el informe como página HTML |
| `--json <archivo>` | Guarda el resultado en JSON |
| `--fail-on <nivel>` | Termina con código 1 si hay algún aviso de esa gravedad o superior: `critical`, `high`, `medium`, `low` o `none`. Por defecto: `high` |
| `--quiet` | Escribe solo el resumen |
| `--config <archivo>` | Archivo de configuración. Por defecto: `config.json` junto a `scan.js` |
| `--no-history` | No compara con el último análisis ni recuerda este |
| `--suppress <id>` `--reason <texto>` | Ignora un aviso |
| `--unsuppress <id>` | Vuelve a mostrar un aviso ignorado |
| `--suppressed` | Lista los avisos ignorados |
| `--quarantine <nombres>` | Saca recursos del servidor |
| `--restore <nombre>` | Devuelve un recurso de la cuarentena |
| `--quarantined` | Lista lo que hay en cuarentena |
| `--no-redact` | Muestra los secretos enteros. Solo para depurar: no compartas un informe hecho así |
| `--help` | Muestra la ayuda |

Códigos de salida: `0` nada en el umbral o por encima, `1` hay avisos en el umbral o por encima, `2` el análisis no se ha podido hacer. Así es fácil lanzarlo antes de cada actualización del servidor.

## Configuración

Todo funciona sin archivo de configuración. Para cambiar algo, copia `config.example.json` como `config.json`. Lo leen tanto la consola como el servidor.

| Clave | Qué es |
|---|---|
| `lang` | Idioma de la consola y de los informes |
| `failOn` | Lo mismo que `--fail-on` |
| `ignore` | Recursos que se saltan, por ejemplo `["test_*", "mi-mapa"]` |
| `scanSelf` | Analiza también el propio escáner. Por defecto `false` |
| `scanSystem` | Dentro del servidor, analiza también los recursos que trae FXServer. Por defecto `false` |
| `serverCfg` | Ruta de `server.cfg` cuando no está junto a `resources` |
| `txData` | Ruta de la carpeta de datos de txAdmin cuando no se encuentra sola |
| `knownHosts` | Dominios con los que tus scripts hablan normalmente, para que enviarles datos no se avise |
| `history` | `false` para no recordar nunca los análisis |
| `dataDir` | Dónde se guardan la memoria y los avisos ignorados. Por defecto: `data/` en la carpeta del escáner |
| `quarantineDir` | Adónde van los recursos en cuarentena |
| `endpoint` | Dirección de tu servidor, por ejemplo `127.0.0.1:30120`, cuando la cuarentena no la saca de `server.cfg` |
| `webhook` | El resumen de Discord |
| `limits` | Los límites de más abajo |

## Idiomas

Português, English, العربية, ไทย, Français, Deutsch, Türkçe, Română, Español y Polski. En la consola, con `--lang` o `lang`. Dentro del servidor cada administrador elige idioma en el panel, y el de partida sale de `set vantix_scanner_lang "es"` en `server.cfg`, después de `lang` en `config.json` y después del idioma del propio servidor.

El inglés y el español son los textos de referencia. Se agradecen correcciones en cualquier traducción.

## Qué hace el propio escáner

Una herramienta que lee tu servidor entero tiene que ser cuidadosa con él.

- Nunca ejecuta el código que analiza. Solo lo lee como texto.
- No envía nada a internet, salvo el resumen de Discord si lo activas.
- Nunca borra ni modifica tus scripts. La cuarentena solo mueve una carpeta, y solo cuando escribes su nombre.
- Dentro del servidor, los permisos se comprueban en el servidor en cada petición. El panel solo enseña lo que el servidor le manda.
- El código y los nombres se muestran como texto, nunca como HTML.
- No sigue enlaces que apuntan fuera de la carpeta que le has dado.
- Los informes tapan los secretos, así que puedes compartir uno para pedir ayuda.

## Límites

Léelo antes de fiarte del resultado.

- **No es un antivirus y no demuestra que un recurso sea seguro.** Encuentra patrones conocidos. Una puerta trasera escrita para esquivarlos, o escondida donde el escáner no puede leer, no la va a encontrar.
- **No puede leer código cifrado ni compilado.** Los recursos con Asset Escrow y el Lua compilado salen como no analizables.
- **Lee Lua y JavaScript**, además de los manifiestos y `server.cfg`. Los recursos en C# van compilados, así que salen como código que no se puede leer.
- **Lee el código sin ejecutarlo.** No sigue los valores de un archivo a otro, así que algunos avisos necesitan que una persona decida: eso es lo que significa «Revisar». El código muy ofuscado se marca como sospechoso, no se entiende.
- **Los eventos protegidos se juzgan por lo que enseña el propio evento.** Si la comprobación está en otro archivo o en el framework, el escáner puede pedirte que revises un evento que está bien.
- **Los avisos de rendimiento son estimaciones.** Para medir, usa el profiler del servidor.
- **No mira tu base de datos, tus jugadores ni la red.** Solo archivos.
- **Límites de tamaño**, para que un archivo enorme no cuelgue el análisis: 2 MB por archivo, 8 niveles de carpetas dentro de un recurso, 150 ms de análisis por archivo, 100 avisos por recurso, y 20 000 archivos y 10 minutos por análisis. Lo que se quede fuera sale en el informe, nunca se salta en silencio. Todos se pueden cambiar en `limits`, en la configuración.
- **Una buena nota no es un certificado.** Significa que no se ha encontrado ninguno de los problemas conocidos en lo que se ha podido leer.

## Añadir reglas

Las reglas están en `rules/`, un archivo cada una, y son datos. La mayoría no necesita tocar el motor.

```js
module.exports = {
  id: 'process-exit',
  category: 'backdoor',
  severity: 'medium',
  confidence: 'review',
  sides: ['server'],
  patterns: {
    lua: [/\bos\s*\.\s*exit\s*\(/g],
    js: [/\bprocess\s*\.\s*exit\s*\(/g],
  },
  escalate: [
    { if: { inHandler: true }, severity: 'high', confidence: 'likely' },
  ],
  title: {
    en: 'Can shut the server down',
    es: 'Puede apagar el servidor',
  },
  what: {
    en: 'This script can close the whole server process.',
    es: 'Este script puede cerrar el proceso entero del servidor.',
  },
  fix: {
    en: 'Check when it happens. If a player can trigger it, remove it.',
    es: 'Mira cuándo ocurre. Si lo puede provocar un jugador, quítalo.',
  },
};
```

- `category` es `backdoor`, `events`, `secrets`, `performance` o `maintenance`.
- `sides` dice dónde se aplica la regla: `server`, `client`, `shared` o `unknown` (un archivo que el manifiesto no carga).
- Los `patterns` se buscan con los comentarios y el contenido de las cadenas de texto en blanco, para que una regla no salte por un comentario. Escribe el patrón como `{ re: /.../g, view: 'code' }` cuando tenga que ver dentro de las cadenas.
- `escalate` cambia la gravedad o la confianza cuando se cumple una condición. Gana el primer paso que coincide. Las condiciones pueden mirar el lado, la ruta, la misma línea (`lineHas`), el archivo entero (`fileHas`), si el código está dentro de un evento (`inHandler`), si los jugadores se descargan el archivo (`clientVisible`) o si otra regla ha visto algo cerca (`signal`). Se combinan con `all`, `any` y `not`.
- Las reglas que necesitan más que un patrón usan un `detector` de `engine/detectors.js` en lugar de `patterns`.

Después:

1. Añade el archivo a la lista de `rules/index.js` y sube la `version` del catálogo.
2. Añade los textos de los demás idiomas en `rules`, dentro de cada `locales/<idioma>.js`.
3. Añade dos ejemplos: `tests/fixtures/<id>/hit/resources/...` con una copia inofensiva del problema, que la regla tiene que avisar, y `tests/fixtures/<id>/pass/resources/...` con código legítimo que se le parece, que tiene que dejar en paz. Los ejemplos solo pueden usar direcciones que no existen, como `example.invalid`.
4. Lanza `node tests/run.js --update` una vez para guardar los resultados esperados, mira qué ha cambiado en `tests/snapshot.json` y, a partir de ahí, `node tests/run.js`.

Las pruebas fallan si una regla no tiene ejemplos, si a un idioma le falta un texto o si alguna nota cambia sin actualizar la foto.

Una regla solo sirve si la gente puede hacer algo con ella: di qué pasa y qué hacer con palabras que entienda el dueño de un servidor, y antes «revisar» que una falsa alarma marcada como segura.

## Pruebas

```
node tests/run.js
```

Las pruebas vienen con el repositorio, no con la descarga de la versión. Tampoco aquí hay dependencias. Para ver el panel en un navegador sin el juego:

```
node tests/panel/serve.js C:\servidor\resources
```

## Avisar de problemas

Para una falsa alarma o algo que no se ha detectado, abre una incidencia: di qué regla y, si puedes, las pocas líneas de código implicadas. Para los problemas de seguridad del propio escáner, mira [SECURITY.md](SECURITY.md).

## Licencia

[MIT](LICENSE).
