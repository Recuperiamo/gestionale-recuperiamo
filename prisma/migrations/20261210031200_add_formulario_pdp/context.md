# Migrazione Formulario e PDP

Questa migrazione aggiunge il flag `pdp` al modello `Client` e i campi HTML dei formulari standard e compensativo alla tabella `ArgomentoDidattico`.

Il flag è falso per i record esistenti. La visibilità del formulario compensativo viene decisa lato server per ogni studente; il formulario standard resta disponibile a tutti gli studenti assegnati.
