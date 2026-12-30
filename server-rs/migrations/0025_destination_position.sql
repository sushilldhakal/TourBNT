-- A destination without a position breaks route maps, nearby ads and supplier areas.
-- NOT VALID: rows from before stay readable, but every new or changed row needs a real position.
ALTER TABLE "global_destinations" ADD CONSTRAINT "global_destinations_position_check"
  CHECK ("latitude" IS NOT NULL AND "longitude" IS NOT NULL AND "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180) NOT VALID;
