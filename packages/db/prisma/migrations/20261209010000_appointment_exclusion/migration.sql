-- Candado anti-doble-reserva a nivel de motor (defensa en profundidad, no solo en la app):
-- dos citas NO canceladas del mismo barbero no pueden solaparse en el tiempo.
-- Requiere btree_gist para combinar la igualdad de "barberId" con el solape de rangos de tiempo.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
  ADD CONSTRAINT "appointment_no_overlap"
  EXCLUDE USING gist (
    "barberId" WITH =,
    tstzrange("inicio", "fin") WITH &&
  )
  WHERE ("estado" <> 'CANCELADA');
