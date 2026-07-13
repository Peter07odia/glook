import { VISION_STYLE_IDS } from '../visionAnalysisService';
import { STYLE_ONTOLOGY } from '../../features/style/styleOntology';

describe('vision style taxonomy', () => {
  it('advertises exactly the shared ontology styles', () => {
    expect(VISION_STYLE_IDS).toEqual(STYLE_ONTOLOGY.map((s) => s.id));
  });
});
