import { bookingValues, toAppointmentRequest } from './booking';

describe('formulaire de réservation', () => {
  it('lit les champs, borne les longueurs et ignore ce qui n’est pas du texte', () => {
    const request = toAppointmentRequest(
      {
        service: ' Coupe homme ',
        day: '2026-10-14',
        time: '09:30',
        name: 'Sophie',
        phone: '06 45 78 12 90',
        email: 'sophie@example.fr',
        message: 'x'.repeat(5_000),
        host: 'pirate.fr',
      },
      'maison.fr',
      '203.0.113.1',
    );
    expect(request).toMatchObject({
      host: 'maison.fr',
      service: 'Coupe homme',
      day: '2026-10-14',
      time: '09:30',
    });
    expect(request.message?.length).toBe(1_001);
    expect(bookingValues({ name: ['x'], email: 'a@b.fr' })).toEqual({
      name: undefined,
      phone: undefined,
      email: 'a@b.fr',
      message: undefined,
    });
  });
});
