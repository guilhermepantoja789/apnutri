-- Add dedicated NUTRITIONIST role for clinical staff separation
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'NUTRITIONIST';
