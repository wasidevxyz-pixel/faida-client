const Settings = require('../models/Settings');

describe('company logo settings persistence', () => {
  const originalFindOne = Settings.findOne;

  afterEach(() => {
    Settings.findOne = originalFindOne;
  });

  test('preserves an uploaded logo while migrating a legacy company name', async () => {
    const uploadedLogo = 'data:image/png;base64,shared-logo';
    const settings = {
      companyName: 'D.Watson Pharmacy',
      logo: uploadedLogo,
      save: jest.fn().mockResolvedValue(undefined)
    };
    Settings.findOne = jest.fn().mockResolvedValue(settings);

    const result = await Settings.getSettings();

    expect(result.companyName).toBe('HK COSMETICS & UG');
    expect(result.logo).toBe(uploadedLogo);
    expect(settings.save).toHaveBeenCalledTimes(1);
  });

  test('normalizes legacy company names on save without dropping the new logo', async () => {
    const uploadedLogo = 'data:image/jpeg;base64,shared-logo';
    const settings = {
      companyName: 'HK COSMETICS & UG',
      logo: '/img/hk-cosmetics-logo.jpeg',
      save: jest.fn().mockImplementation(function () {
        return Promise.resolve(this);
      })
    };
    Settings.findOne = jest.fn().mockResolvedValue(settings);

    const result = await Settings.updateSettings({
      companyName: 'H&K',
      logo: uploadedLogo
    }, 'admin-id');

    expect(result.companyName).toBe('HK COSMETICS & UG');
    expect(result.logo).toBe(uploadedLogo);
    expect(result.updatedBy).toBe('admin-id');
  });
});
