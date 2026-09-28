import { toLegal } from './siret-lookup.service';

const SIRET = '55208131766522';

const result = {
  nom_complet: 'PLOMBERIE MARTIN (JULIEN MARTIN)',
  nom_raison_sociale: null,
  nature_juridique: '1000',
  etat_administratif: 'A',
  dirigeants: [{ nom: 'MARTIN', prenoms: 'JULIEN', type_dirigeant: 'personne physique' }],
  matching_etablissements: [
    {
      siret: SIRET,
      adresse: '12 RUE DES CARMES 45000 ORLEANS',
      code_postal: '45000',
      libelle_commune: 'ORLEANS',
      etat_administratif: 'A',
    },
  ],
};

describe('toLegal', () => {
  it('pré-remplit les mentions légales depuis l’établissement du SIRET', () => {
    expect(toLegal(SIRET, result)).toEqual({
      found: true,
      legal: {
        legalName: 'PLOMBERIE MARTIN (JULIEN MARTIN)',
        legalForm: 'EI',
        director: 'Julien Martin',
        street: '12 Rue des Carmes',
        postalCode: '45000',
        city: 'Orleans',
      },
    });
  });

  it('prend l’adresse détaillée du siège et ne cite qu’un gérant ou un président', () => {
    const company = {
      ...result,
      nature_juridique: '5710',
      nom_raison_sociale: 'MARTIN SERVICES',
      dirigeants: [
        {
          nom: 'PEDINI (BACONNET)',
          prenoms: 'CLAIRE',
          qualite: 'Administrateur',
          type_dirigeant: 'personne physique',
        },
        {
          nom: 'DURAND (LEROY)',
          prenoms: 'PAUL',
          qualite: 'Président',
          type_dirigeant: 'personne physique',
        },
      ],
      siege: {
        siret: SIRET,
        numero_voie: '22',
        type_voie: 'AVENUE',
        libelle_voie: 'DE WAGRAM',
      },
      matching_etablissements: [
        {
          ...result.matching_etablissements[0],
          adresse: '22-30 22 AVENUE DE WAGRAM 45000 ORLEANS',
        },
      ],
    };
    expect(toLegal(SIRET, company).legal).toMatchObject({
      legalForm: 'SAS',
      director: 'Paul Durand',
      street: '22 Avenue de Wagram',
    });
    const administratorsOnly = { ...company, dirigeants: company.dirigeants.slice(0, 1) };
    expect(toLegal(SIRET, administratorsOnly).legal?.director).toBe('');
  });

  it('laisse la forme juridique vide quand elle n’est pas connue', () => {
    expect(toLegal(SIRET, { ...result, nature_juridique: '9999' }).legal?.legalForm).toBe('');
  });

  it.each([
    ['introuvable', undefined],
    ['autre établissement', { ...result, matching_etablissements: [] }],
    [
      'établissement fermé',
      {
        ...result,
        matching_etablissements: [
          { ...result.matching_etablissements[0], etat_administratif: 'F' },
        ],
      },
    ],
    ['non diffusible', { ...result, nom_complet: '[ND]', nom_raison_sociale: '[ND]' }],
  ])('renvoie vers la saisie manuelle : %s', (_label, value) => {
    expect(toLegal(SIRET, value)).toEqual({ found: false, legal: null });
  });
});
