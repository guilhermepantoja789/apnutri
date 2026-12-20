-- Add REQUESTED status for free booking requests that do not block the slot until Pix proof or staff confirmation
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'REQUESTED';
