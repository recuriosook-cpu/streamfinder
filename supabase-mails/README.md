# Plantillas de los mails de Supabase

Los únicos mails que manda Glynbox los manda Supabase: confirmar la cuenta y
recuperar la contraseña. Salen en inglés para quien tiene la app en inglés
(desde la 1.0.16) y en portugués para quien usa la app (desde la 1.0.29) o la
web en portugués.

## Cómo elige el idioma

La app guarda el idioma en los datos de la cuenta (`user_metadata.idioma`):
en el registro (para que el mail de confirmación salga bien de entrada) y cada
vez que cambia (`glynbox-mobile/src/i18n/useSincronizarIdioma.ts`). La web
también (`components/SincronizarIdioma.tsx`). La plantilla lo lee como `{{ .Data.idioma }}`:

- `"en"` → inglés.
- `"pt"` → portugués.
- cualquier otra cosa, o nada (cuentas de antes de la 1.0.16, o de la web
  en castellano) →
  castellano, como siempre.

La condición es `{{ if and .Data.idioma (eq .Data.idioma "en") }}`, y después
`{{ else if and .Data.idioma (eq .Data.idioma "pt") }}`: el `and` de adelante
evita comparar un valor vacío, que en las plantillas de Go da error.

## Cómo cargarlas

Supabase Dashboard → proyecto de **Glynbox** → **Authentication → Emails →
Templates** (en algunas versiones: Authentication → Email Templates).

En cada una se reemplazan el asunto y el cuerpo **enteros**, no se agrega nada
a lo que ya está. El asunto es una sola línea.

1. **Confirm signup**
   - Subject:

     ```
     {{ if and .Data.idioma (eq .Data.idioma "en") }}Confirm your Glynbox account{{ else if and .Data.idioma (eq .Data.idioma "pt") }}Confirme sua conta do Glynbox{{ else }}Confirmá tu cuenta de Glynbox{{ end }}
     ```

   - Message body: pegá entero `confirmar-cuenta.html`.
2. **Reset Password**
   - Subject:

     ```
     {{ if and .Data.idioma (eq .Data.idioma "en") }}Reset your Glynbox password{{ else if and .Data.idioma (eq .Data.idioma "pt") }}Mude sua senha do Glynbox{{ else }}Cambiá tu contraseña de Glynbox{{ end }}
     ```

   - Message body: pegá entero `recuperar-contrasena.html`.
3. **Save** en cada una.

Si al probar el asunto llega con las llaves `{{ ... }}` a la vista, es que tu
proyecto no procesa plantillas en el asunto: dejalo en los tres idiomas, por ejemplo
`Confirmá tu cuenta · Confirme sua conta · Confirm your account` y
`Cambiá tu contraseña · Mude sua senha · Reset your password`.

## Cómo probarlas

1. **Confirmar cuenta:** con la app en inglés (Ajustes → Idioma → English),
   registrate con un mail de prueba. El mail tiene que llegar en inglés. Con la
   app en castellano, en castellano. En portugués, lo mismo con la app (Ajustes →
   Idioma → Português) o desde glynbox.com/pt/auth.
2. **Recuperar contraseña:** desde Ajustes → Cambiar contraseña, con una cuenta
   que ya abrió la app en inglés (o en portugués) al menos una vez: ahí se guarda
   el idioma.
3. En el editor de Supabase, la vista previa no tiene datos de cuenta: muestra
   siempre la parte en castellano. Es normal.
