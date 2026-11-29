import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { RoundSettingsModal } from './round-settings-modal';

describe('RoundSettingsModal', () => {
  let component: RoundSettingsModal;
  let fixture: ComponentFixture<RoundSettingsModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoundSettingsModal],
    }).compileComponents();

    fixture = TestBed.createComponent(RoundSettingsModal);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should emit save event on submit', () => {
    const { vi } = import.meta.vitest;
    const emitSpy = vi.spyOn(component.save, 'emit');
    component.submit();
    expect(emitSpy).toHaveBeenCalled();
  });

  it('should handle price fixing toggle', () => {
    component.togglePriceFixing('Wheat');
    expect(component.isPriceFixed('Wheat')).toBe(true);
    component.togglePriceFixing('Wheat');
    expect(component.isPriceFixed('Wheat')).toBe(false);
  });

  it('should get correct crop name', () => {
    expect(component.getCropName('Wheat')).toBe('Weizen');
    expect(component.getCropName('Unknown')).toBe('Unknown');
  });

  it('should render translations', () => {
    expect(component.t('settings.title')).toBe('Rundeneinstellungen');
  });

  it('should hide helper hints when difficulty is hard', () => {
    fixture.componentRef.setInput('difficulty', 'normal');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="machines-economics-strip"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="organic-animals-indicator"]')).toBeTruthy();

    fixture.componentRef.setInput('difficulty', 'hard');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="machines-economics-strip"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="organic-animals-indicator"]')).toBeNull();
  });

  it('should clear fertilizer and pesticide immediately when organic is enabled', () => {
    component.settings = {
      machines: 1,
      organic: false,
      fertilizer: true,
      pesticide: true,
      organisms: false,
      priceFixing: {},
    };

    component.settings.organic = true;
    component.onOrganicChange(true);

    expect(component.settings.fertilizer).toBe(false);
    expect(component.settings.pesticide).toBe(false);
  });

  it('should scale machine investment cost proportionally for shorter games and cap at 1x for longer games', () => {
    component.settings.machines = 2; // base 8000 €
    component.totalRounds = 6;
    expect(component.machineInvestmentCost).toBe(2400);

    component.totalRounds = 20;
    expect(component.machineInvestmentCost).toBe(8000);

    component.totalRounds = 35;
    expect(component.machineInvestmentCost).toBe(8000);
  });

  it('should not show misleading pesticide continuous-use penalty in tooltip', () => {
    fixture.componentRef.setInput('difficulty', 'normal');
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Daueranwendung');
  });
});
