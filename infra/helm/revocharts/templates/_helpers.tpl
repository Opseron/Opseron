{{/*
Common labels applied to all resources.
Usage: {{ include "opseron.labels" . }}
*/}}
{{- define "opseron.labels" -}}
chart: {{ .Chart.Name }}-{{ .Chart.Version }}
release: {{ .Release.Name }}
heritage: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels used by Deployments and Services to match pods.
Usage: {{ include "opseron.selectorLabels" (dict "name" $name "Release" .Release) }}
*/}}
{{- define "opseron.selectorLabels" -}}
app: {{ .name }}
release: {{ .Release.Name }}
{{- end }}

{{/*
imagePullPolicy: Always when tag is "latest", IfNotPresent otherwise.
Usage: {{ include "opseron.imagePullPolicy" . }}
*/}}
{{- define "opseron.imagePullPolicy" -}}
{{- if eq .Values.image.tag "latest" -}}
Always
{{- else -}}
IfNotPresent
{{- end -}}
{{- end }}

{{/*
Full image reference for a named service.
Usage: {{ include "opseron.image" (dict "name" $name "Values" .Values) }}
*/}}
{{- define "opseron.image" -}}
{{ .Values.image.registry }}/{{ .Values.github.org }}/{{ .name }}:{{ .Values.image.tag }}
{{- end }}
