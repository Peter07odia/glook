import { Alert } from 'react-native';
import { confirmDiscardChanges } from '../confirmDiscardChanges';

describe('confirmDiscardChanges', () => {
  afterEach(() => jest.restoreAllMocks());

  it('asks "Discard changes?" and only Discard proceeds', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const onDiscard = jest.fn();

    confirmDiscardChanges(onDiscard);

    expect(alert).toHaveBeenCalledTimes(1);
    const [title, , buttons] = alert.mock.calls[0];
    expect(title).toBe('Discard changes?');
    const labels = (buttons ?? []).map(button => button.text);
    expect(labels).toEqual(['Keep editing', 'Discard']);

    (buttons ?? [])[0].onPress?.();
    expect(onDiscard).not.toHaveBeenCalled();

    (buttons ?? [])[1].onPress?.();
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });
});
