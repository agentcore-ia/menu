# Beneficios sin código de WhatsApp — 4/12/2026

El dueño autorizó quitar temporalmente la verificación para usar beneficios.
El registro conserva el celular obligatorio. No se marca como verificado.
El servidor devuelve `beneficiosHabilitados: true` para las cuentas pendientes
cuando `capta_ajustes.beneficios_sin_verificacion.valor.activo` es `true`.
Los tokens pendientes no abren el historial de pedidos de ese teléfono.
Se conservan pertenencia del cupón, vencimientos y límites por celular.

Para activar hoy sin compilar Hostinger mientras los comercios trabajan,
las cuentas usan la API actualizada del respaldo. El resto del menú y los
redireccionamientos OAuth siguen usando `CAPTA_DASHBOARD_URL`.

Variables de Vercel (producción):

- `CAPTA_CUENTA_URL=https://seguimiento.capta.ar`
- `CAPTA_CUENTA_IP=169.58.10.31`

La conexión HTTPS conserva el nombre de dominio y valida su certificado;
solo se resuelve a la IP del respaldo. No se deshabilita TLS ni se cambia DNS.
El respaldo necesita conservar el router HTTPS de seguimiento y su certificado.

Cuando el principal sirva `2bb99a15` o un descendiente que incluya el cambio,
se pueden quitar estas dos variables y volver a desplegar Vercel para que las
cuentas usen nuevamente el principal. La opción temporal sigue en la base.
Para exigir códigos otra vez, poner `activo=false` y comprobar antes que el
WhatsApp de Capta esté conectado. No borrar las cuentas pendientes.
