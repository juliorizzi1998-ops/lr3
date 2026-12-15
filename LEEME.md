# LR3, web privada

Una web con dos claves:

- **Equipo**: lo ve todo y puede editar el tablero.
- **Discográfica**: ve el viaje, el plan de comunicación, la ruta y las canciones. No recibe pendientes, equipo ni notas internas, y no puede editar.

## Subirla a Railway

1. **GitHub.** Crea un repositorio **privado** llamado `lr3-web` y sube todo lo que hay dentro de esta carpeta (no la carpeta en sí: `package.json` tiene que quedar en la raíz). Que sea privado importa: `semilla.json` lleva los datos del tablero.
2. **Railway.** New Project, Deploy from GitHub repo, y elige `lr3-web`.
3. **Claves.** En el servicio, pestaña Variables, añade:
   - `CLAVE_EQUIPO`: la clave del equipo
   - `CLAVE_DISCO`: la clave de la discográfica

   Distintas entre sí y de 8 caracteres o más.
4. **Volumen.** Haz clic derecho en el fondo del proyecto, crea un volumen, conéctalo al servicio y pon como ruta `/data`. Ahí se guardan los cambios del tablero.
5. **Despliega** los cambios.
6. **Dirección.** En Settings, Networking, pulsa Generate Domain para probarla. Si falta algo, la propia web te dice qué.

## Poner lr3.leorizzi.com

1. En Settings, Networking, Custom Domain, escribe `lr3.leorizzi.com`.
2. Railway te da **dos registros**: un CNAME y un TXT. Añade los dos, tal cual, donde gestionas el dominio leorizzi.com. Sin el TXT no funciona.
3. No toques los registros que ya hay: tu web actual sigue igual.

## Día a día

- **Cambiar una clave:** cambia la variable en Railway. Quien entró con la antigua tendrá que volver a entrar.
- **Copia de seguridad:** entra como equipo y usa «Descargar copia de los datos», al final del tablero.
- **`semilla.json`** solo se usa la primera vez. Después mandan los datos del volumen.
- **Cambiar textos o fotos:** están en `web/index.html` y `web/img`.

## Probarla en tu ordenador

    CLAVE_EQUIPO=equipo-prueba CLAVE_DISCO=disco-prueba node server.js

Y abre http://localhost:3000
