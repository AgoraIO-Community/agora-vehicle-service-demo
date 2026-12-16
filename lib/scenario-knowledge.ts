export const vehicles = [
  { year: '2023', make: 'Mazda', model: 'CX-5' },
  { year: '2024', make: 'Mazda', model: 'CX-5' },
  { year: '2023', make: 'Mazda', model: 'Mazda3' },
] as const;

export const services = [
  {
    id: 'inspection',
    name: 'General inspection',
    minutes: 30,
    description: 'Have a technician check a warning light, noise or vibration.',
  },
  {
    id: 'maintenance',
    name: 'Routine maintenance',
    minutes: 60,
    description: 'Schedule a routine check of fluids, filters and tire condition.',
  },
] as const;

export const shopHours = { open: '09:00', close: '17:00' } as const;

export const SCENARIO_KNOWLEDGE = {
  shopName: 'Harborline Auto',
  business: 'Harborline Auto Service',
  timeZone: 'America/New_York',
  city: 'Boston',
  officeHours: 'Monday through Friday, ' + shopHours.open + ' to ' + shopHours.close,
  services,
  sampleVehicles: vehicles,
} as const;
