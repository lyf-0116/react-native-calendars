import React from 'react';
import {fireEvent, render} from '@testing-library/react-native';
import XDate from 'xdate';
import Calendar from '..';
import CalendarList from '../../calendar-list';
import {page, compareCalendarDays, isCalendarDateInRange, getCalendarDayDifference} from '../../dateutils';
import {xdateToData} from '../../interface';

const TEST_ID = 'schedule-calendar';
const LIST_TEST_ID = 'schedule-list';

const periodMarkedDates = {
  '2026-12-31': {startingDay: true, endingDay: false, color: '#00BBF2'},
  '2027-01-01': {startingDay: false, endingDay: false, color: '#00BBF2'},
  '2027-01-02': {startingDay: false, endingDay: true, color: '#00BBF2'}
};

describe('schedule date boundaries', () => {
  describe('six-week pages', () => {
    it.each([
      [2026, 2, 1],
      [2026, 3, 1],
      [2027, 1, 1],
      [2027, 2, 1],
      [2026, 12, 1]
    ])('keeps %04d-%02d on Monday start at exactly six weeks', (year, month, firstDay) => {
      const days = page(new XDate(year, month - 1, 1), firstDay, true);

      expect(days).toHaveLength(42);
      expect(days.slice(0, 7)).toHaveLength(7);
      expect(days.slice(35)).toHaveLength(7);

      days.forEach((day, index) => {
        if (index > 0) {
          expect(day.diffDays(days[index - 1])).toBe(-1);
        }
        expect(day.getDay()).toBe((firstDay + index) % 7);
      });
    });

    it.each([
      [new XDate(2023, 11, 1), ['2023-12-31', '2024-01-01', '2024-01-02']],
      [new XDate(2026, 11, 1), ['2026-12-31', '2027-01-01', '2027-01-02']]
    ])('contains the full cross-year range in the December six-week page', (month, rangeDates) => {
      const days = page(month, 1, true).map(day => day.toString('yyyy-MM-dd'));

      rangeDates.forEach(dateString => expect(days).toContain(dateString));
      expect(days[days.indexOf(rangeDates[0]) + 2]).toBe(rangeDates[2]);
    });
  });

  describe('calendar day identity', () => {
    it('uses date keys for night counts and callback data', () => {
      expect(getCalendarDayDifference('2026-12-31', '2027-01-02')).toBe(2);
      expect(getCalendarDayDifference('2026-12-31', '2027-01-02') + 1).toBe(3);
      expect(xdateToData('2027-01-02')).toMatchObject({
        year: 2027,
        month: 1,
        day: 2,
        dateString: '2027-01-02',
        timestamp: Date.UTC(2027, 0, 2)
      });
    });

    it('compares calendar days instead of sub-day millisecond differences', () => {
      const startOfDay = new XDate(2026, 11, 31, 0, 1, 0);
      const endOfDay = new XDate(2026, 11, 31, 23, 59, 0);
      const afterMidnight = new XDate(2027, 0, 1, 1, 0, 0);

      expect(compareCalendarDays(startOfDay, endOfDay)).toBe(0);
      expect(isCalendarDateInRange(endOfDay, '2026-12-31', '2027-01-02')).toBe(true);
      expect(compareCalendarDays(endOfDay, afterMidnight)).toBe(-1);
      expect(isCalendarDateInRange(afterMidnight, '2026-12-31', '2026-12-31')).toBe(false);
    });
  });

  describe('Calendar range rendering', () => {
    it('passes every cross-year day as the same date string used by its cell', () => {
      const onDayPress = jest.fn();
      const {getByTestId} = render(
        <Calendar
          testID={TEST_ID}
          initialDate="2026-12-01"
          firstDay={1}
          showSixWeeks
          hideExtraDays={false}
          markingType="period"
          markedDates={periodMarkedDates}
          onDayPress={onDayPress}
        />
      );

      for (const dateString of ['2026-12-31', '2027-01-01', '2027-01-02']) {
        const cell = getByTestId(`${TEST_ID}.day_${dateString}`);
        fireEvent.press(cell);
        expect(onDayPress).toHaveBeenLastCalledWith(expect.objectContaining({dateString}));
      }
      expect(onDayPress).toHaveBeenCalledTimes(3);
    });

    it('blocks dates before the minimum day and disabled weekdays', () => {
      const onDayPress = jest.fn();
      const {getByTestId} = render(
        <Calendar
          testID={TEST_ID}
          initialDate="2026-12-01"
          firstDay={1}
          minDate="2026-12-07"
          disabledByWeekDays={[1]}
          onDayPress={onDayPress}
        />
      );

      fireEvent.press(getByTestId(`${TEST_ID}.day_2026-12-06`));
      fireEvent.press(getByTestId(`${TEST_ID}.day_2026-12-07`));
      expect(onDayPress).not.toHaveBeenCalled();

      fireEvent.press(getByTestId(`${TEST_ID}.day_2026-12-08`));
      expect(onDayPress).toHaveBeenCalledWith(expect.objectContaining({dateString: '2026-12-08'}));
    });
  });

  describe('CalendarList adjacent month cells', () => {
    it('does not treat January filler cells in the February item as selectable February options', () => {
      const onDayPress = jest.fn();
      const listTree = render(
        <CalendarList
          testID={LIST_TEST_ID}
          current="2026-02-01"
          firstDay={1}
          showSixWeeks
          hideExtraDays={false}
          pastScrollRange={1}
          futureScrollRange={1}
          onDayPress={onDayPress}
        />
      );
      const {getByTestId, queryByTestId} = listTree;
      const februaryCells = listTree.queryAllByTestId(/^schedule-list\.item_2026-02\.day_\d{4}-\d{2}-\d{2}$/);

      expect(februaryCells).toHaveLength(42);

      const januaryCellInFebruary = getByTestId(`${LIST_TEST_ID}.item_2026-02.day_2026-01-31`);

      fireEvent.press(januaryCellInFebruary);

      expect(onDayPress).not.toHaveBeenCalled();
      expect(queryByTestId(`${LIST_TEST_ID}.item_2026-02.day_2026-02-01`)).toBeDefined();
    });
  });
});
