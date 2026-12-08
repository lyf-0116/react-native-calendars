import findIndex from 'lodash/findIndex';
import PropTypes from 'prop-types';
import XDate from 'xdate';
import React, {forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState} from 'react';
import {
  AccessibilityInfo,
  FlatList,
  FlatListProps,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  useWindowDimensions,
  View,
  ViewStyle
} from 'react-native';

import {extractCalendarProps, extractHeaderProps} from '../componentUpdater';
import {parseDate, toMarkingFormat, xdateToData} from '../interface';
import {page, sameDate, sameMonth} from '../dateutils';
import constants from '../commons/constants';
import {ContextProp} from '../types';
import styleConstructor from './style';
import Calendar, {CalendarProps} from '../calendar';
import CalendarListItem from './item';
import CalendarHeader from '../calendar/header/index';

const CALENDAR_WIDTH = constants.screenWidth;
const CALENDAR_HEIGHT = 360;
const PAST_SCROLL_RANGE = 50;
const FUTURE_SCROLL_RANGE = 50;

export interface CalendarListProps extends CalendarProps, Omit<FlatListProps<any>, 'data' | 'renderItem'> {
  /** Max amount of months allowed to scroll to the past. Default = 50 */
  pastScrollRange?: number;
  /** Max amount of months allowed to scroll to the future. Default = 50 */
  futureScrollRange?: number;
  /** Used when calendar scroll is horizontal, default is device width, pagination should be disabled */
  calendarWidth?: number;
  /** Dynamic calendar height */
  calendarHeight?: number;
  /** Style for the List item (the calendar) */
  calendarStyle?: ViewStyle;
  /** Whether to use static header that will not scroll with the list (horizontal only) */
  staticHeader?: boolean;
  /** Enable or disable vertical / horizontal scroll indicator. Default = false */
  showScrollIndicator?: boolean;
  /** Whether to animate the auto month scroll */
  animateScroll?: boolean;
}

export interface CalendarListImperativeMethods {
  scrollToDay: (date: XDate | string, offset: number, animated: boolean) => void;
  scrollToMonth: (date: XDate | string) => void;
}

/**
 * @description: Calendar List component for both vertical and horizontal calendars
 * @extends: Calendar
 * @extendslink: docs/Calendar
 * @example: https://github.com/wix/react-native-calendars/blob/master/example/src/screens/calendarsList.js
 * @gif: https://github.com/wix/react-native-calendars/blob/master/demo/assets/calendar-list.gif
 */
const CalendarList = (props: CalendarListProps & ContextProp, ref: any) => {
  useImperativeHandle(ref, () => ({
    scrollToDay: (date: XDate | string, offset: number, animated: boolean) => {
      scrollToDay(date, offset, animated);
    },
    scrollToMonth: (date: XDate | string) => {
      scrollToMonth(date);
    }
  }));

  const {
    /** Calendar props */
    theme,
    current,
    firstDay,
    markedDates,
    headerStyle,
    onMonthChange,
    onVisibleMonthsChange,
    /** CalendarList props */
    pastScrollRange = PAST_SCROLL_RANGE,
    futureScrollRange = FUTURE_SCROLL_RANGE,
    calendarHeight = CALENDAR_HEIGHT,
    calendarWidth,
    calendarStyle,
    animateScroll = false,
    showScrollIndicator = false,
    staticHeader,
    /** View props */
    testID,
    style: propsStyle,
    onLayout,
    removeClippedSubviews,
    /** ScrollView props */
    horizontal = false,
    pagingEnabled,
    scrollEnabled = true,
    nestedScrollEnabled = true,
    scrollsToTop = false,
    keyExtractor = (_: any, index: number) => String(index),
    keyboardShouldPersistTaps,
    onScroll,
    scrollEventThrottle = 16,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollBegin,
    onMomentumScrollEnd,
    /** FlatList props */
    contentContainerStyle,
    onEndReachedThreshold,
    onEndReached,
    onHeaderLayout,
    accessibilityElementsHidden,
    importantForAccessibility
  } = props;

  const calendarProps = extractCalendarProps(props);
  const headerProps = extractHeaderProps(props);
  const windowDimensions = useWindowDimensions();
  const [measuredCalendarWidth, setMeasuredCalendarWidth] = useState<number>();
  const effectiveCalendarWidth = calendarWidth ?? measuredCalendarWidth ?? (windowDimensions.width || CALENDAR_WIDTH);
  const calendarSize = horizontal ? effectiveCalendarWidth : calendarHeight;
  const shouldUseStaticHeader = staticHeader && horizontal;

  const [currentMonth, setCurrentMonth] = useState(parseDate(current));

  const shouldFixRTL = useMemo(() => !constants.isRN73() && constants.isAndroidRTL && horizontal, [horizontal]);
  /**
   * we render a lot of months in the calendar list and we need to measure the header only once
   * so we use this ref to limit the header measurement to the first render
   */
  const shouldMeasureHeader = useRef(true);

  const style = useRef(styleConstructor(theme));
  const list = useRef<any>();
  const range = useRef(horizontal ? 1 : 3);
  const initialDate = useRef(parseDate(current) || new XDate());
  const visibleMonth = useRef(currentMonth);
  const currentMonthRef = useRef(currentMonth);
  const scrollTargetIndex = useRef<number | null>(null);
  const lastPageIndex = useRef<number | null>(null);
  const previousCalendarSize = useRef(calendarSize);
  const previousScrollRanges = useRef({past: pastScrollRange, future: futureScrollRange});
  const previousCurrent = useRef(current);
  const scrollToMonthRef = useRef<(date: XDate | string, animated?: boolean) => void>();

  const items: XDate[] = useMemo(() => {
    const months: any[] = [];
    for (let i = 0; i <= pastScrollRange + futureScrollRange; i++) {
      const rangeDate = initialDate.current?.clone().addMonths(i - pastScrollRange, true);
      months.push(rangeDate);
    }
    return months;
  }, [pastScrollRange, futureScrollRange]);

  const staticHeaderStyle = useMemo(() => {
    return [style.current.staticHeader, headerStyle];
  }, [headerStyle]);

  const listStyle = useMemo(() => {
    return [style.current.container, propsStyle];
  }, [propsStyle]);

  const initialDateIndex = useMemo(() => {
    return findIndex(items, function (item) {
      return item.toString() === initialDate.current?.toString();
    });
  }, [items]);

  const getDateIndex = useCallback(
    (date: XDate | string) => {
      return findIndex(items, function (item) {
        return item.toString() === date.toString();
      });
    },
    [items]
  );

  const getMonthIndex = useCallback(
    (date?: XDate) => {
      return findIndex(items, function (item) {
        return sameMonth(item, date);
      });
    },
    [items]
  );

  const reportMonthChange = useCallback(
    (month: XDate) => {
      const data = xdateToData(month.clone());
      onMonthChange?.(data);
      onVisibleMonthsChange?.([data]);
      AccessibilityInfo.announceForAccessibility(month.toString('MMMM yyyy'));
    },
    [onMonthChange, onVisibleMonthsChange]
  );

  useEffect(() => {
    currentMonthRef.current = currentMonth;
  }, [currentMonth]);

  const updateVisibleMonth = useCallback(
    (month: XDate, reportSkippedMonths = false) => {
      const previousMonth = visibleMonth.current;
      if (sameMonth(previousMonth, month)) {
        return;
      }

      if (reportSkippedMonths && previousMonth) {
        const previousIndex = getMonthIndex(previousMonth);
        const nextIndex = getMonthIndex(month);
        if (previousIndex !== -1 && nextIndex !== -1 && Math.abs(nextIndex - previousIndex) > 1) {
          const step = nextIndex > previousIndex ? 1 : -1;
          for (let index = previousIndex + step; index !== nextIndex; index += step) {
            reportMonthChange(items[index]);
          }
        }
      }

      visibleMonth.current = month;
      currentMonthRef.current = month;
      setCurrentMonth(month);
      reportMonthChange(month);
    },
    [getMonthIndex, items, reportMonthChange]
  );

  const scrollToMonth = useCallback(
    (date: XDate | string, animated = animateScroll) => {
      const targetDate = parseDate(date);
      if (!targetDate) {
        return;
      }

      const monthIndex = getMonthIndex(targetDate);
      const diffMonths = Math.round(initialDate.current?.clone().setDate(1).diffMonths(targetDate.clone().setDate(1)));
      const pageIndex = monthIndex !== -1 ? monthIndex : pastScrollRange + diffMonths;
      const scrollIndex = shouldFixRTL ? pastScrollRange - diffMonths : pageIndex;
      const scrollAmount = calendarSize * scrollIndex;
      const targetMonth = monthIndex !== -1 ? items[monthIndex] : targetDate;

      updateVisibleMonth(targetMonth);

      if (scrollAmount !== 0 && list.current) {
        scrollTargetIndex.current = animated ? scrollIndex : null;
        list.current.scrollToOffset({offset: scrollAmount, animated});
      } else {
        scrollTargetIndex.current = null;
      }
    },
    [animateScroll, calendarSize, getMonthIndex, items, pastScrollRange, shouldFixRTL, updateVisibleMonth]
  );

  useEffect(() => {
    scrollToMonthRef.current = scrollToMonth;
  }, [scrollToMonth]);

  useEffect(() => {
    if (current) {
      scrollToMonthRef.current?.(new XDate(current), previousCurrent.current !== current && animateScroll);
    }
    previousCurrent.current = current;
  }, [animateScroll, current]);

  useEffect(() => {
    if (previousCalendarSize.current === calendarSize) {
      return;
    }

    previousCalendarSize.current = calendarSize;
    scrollToMonth(currentMonthRef.current || initialDate.current, false);
  }, [calendarSize, scrollToMonth]);

  useEffect(() => {
    const previousRanges = previousScrollRanges.current;
    if (previousRanges.past === pastScrollRange && previousRanges.future === futureScrollRange) {
      return;
    }

    previousScrollRanges.current = {past: pastScrollRange, future: futureScrollRange};
    scrollToMonth(currentMonthRef.current || initialDate.current, false);
  }, [futureScrollRange, pastScrollRange, scrollToMonth]);

  const scrollToDay = (date: XDate | string, offset: number, animated: boolean) => {
    const scrollTo = parseDate(date);
    const diffMonths = Math.round(initialDate?.current?.clone().setDate(1).diffMonths(scrollTo?.clone().setDate(1)));
    let scrollAmount = calendarSize * pastScrollRange + diffMonths * calendarSize + (offset || 0);

    if (!horizontal) {
      let week = 0;
      const days = page(scrollTo, firstDay);
      for (let i = 0; i < days.length; i++) {
        week = Math.floor(i / 7);
        if (sameDate(days[i], scrollTo)) {
          scrollAmount += 46 * week;
          break;
        }
      }
    }

    if (scrollAmount !== 0) {
      list?.current?.scrollToOffset({offset: scrollAmount, animated});
    }
  };

  const addMonth = useCallback(
    (count: number) => {
      const day = currentMonth?.clone().addMonths(count, true);
      if (sameMonth(day, currentMonth) || getDateIndex(day) === -1) {
        return;
      }
      scrollToMonth(day);
    },
    [currentMonth, getDateIndex, scrollToMonth]
  );

  const getMarkedDatesForItem = useCallback(
    (item?: XDate) => {
      if (markedDates && item) {
        for (const key of Object.keys(markedDates)) {
          if (sameMonth(new XDate(key), new XDate(item))) {
            return markedDates;
          }
        }
      }
    },
    [markedDates]
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<XDate> | undefined | null, index: number) => {
      return {
        length: calendarSize,
        offset: calendarSize * index,
        index
      };
    },
    [calendarSize]
  );

  const getPageIndex = useCallback(
    (offset: number) => {
      if (!items.length || calendarSize <= 0) {
        return -1;
      }

      const rawIndex = Math.max(0, Math.min(items.length - 1, Math.round(offset / calendarSize)));
      if (!shouldFixRTL) {
        return rawIndex;
      }

      return Math.max(0, Math.min(items.length - 1, pastScrollRange * 2 - rawIndex));
    },
    [calendarSize, items.length, pastScrollRange, shouldFixRTL]
  );

  const syncCurrentMonthFromOffset = useCallback(
    (offset: number, reportSkippedMonths = false) => {
      const index = getPageIndex(offset);
      if (index !== -1) {
        lastPageIndex.current = index;
        updateVisibleMonth(items[index], reportSkippedMonths);
      }
      return index;
    },
    [getPageIndex, items, updateVisibleMonth]
  );

  const handleListLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const width = event.nativeEvent.layout.width;
      if (horizontal && !calendarWidth && width > 0 && width !== measuredCalendarWidth) {
        setMeasuredCalendarWidth(width);
      }
      onLayout?.(event);
    },
    [calendarWidth, horizontal, measuredCalendarWidth, onLayout]
  );

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (horizontal) {
        const offset = event.nativeEvent.contentOffset.x;
        const pageIndex = getPageIndex(offset);
        const targetIndex = scrollTargetIndex.current;

        if (targetIndex === null) {
          syncCurrentMonthFromOffset(offset, true);
        } else if (pageIndex === targetIndex) {
          scrollTargetIndex.current = null;
        }
      }
      onScroll?.(event);
    },
    [getPageIndex, horizontal, onScroll, syncCurrentMonthFromOffset]
  );

  const handleScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollTargetIndex.current = null;
      onScrollBeginDrag?.(event);
    },
    [onScrollBeginDrag]
  );

  const handleScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (horizontal) {
        syncCurrentMonthFromOffset(event.nativeEvent.contentOffset.x, true);
      }
      onScrollEndDrag?.(event);
    },
    [horizontal, onScrollEndDrag, syncCurrentMonthFromOffset]
  );

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const targetIndex = scrollTargetIndex.current;
      scrollTargetIndex.current = null;
      if (horizontal) {
        syncCurrentMonthFromOffset(event.nativeEvent.contentOffset.x, targetIndex === null);
      }
      onMomentumScrollEnd?.(event);
    },
    [horizontal, onMomentumScrollEnd, syncCurrentMonthFromOffset]
  );

  const isDateInRange = useCallback(
    date => {
      for (let i = -range.current; i <= range.current; i++) {
        const newMonth = (currentMonth || initialDate.current)?.clone().addMonths(i, true);
        if (sameMonth(date, newMonth)) {
          return true;
        }
      }
      return false;
    },
    [currentMonth]
  );

  const renderItem = useCallback(
    ({item}: {item: XDate}) => {
      const dateString = toMarkingFormat(item);
      const [year, month] = dateString.split('-');
      const testId = `${testID}.item_${year}-${month}`;
      const onHeaderLayoutToPass = shouldMeasureHeader.current ? onHeaderLayout : undefined;
      shouldMeasureHeader.current = false;
      return (
        <CalendarListItem
          {...calendarProps}
          testID={testId}
          markedDates={getMarkedDatesForItem(item)}
          item={item}
          style={calendarStyle}
          // @ts-expect-error - type mismatch - ScrollView's 'horizontal' is nullable
          horizontal={horizontal}
          calendarWidth={effectiveCalendarWidth}
          calendarHeight={calendarHeight}
          scrollToMonth={scrollToMonth}
          visible={isDateInRange(item)}
          onHeaderLayout={onHeaderLayoutToPass}
        />
      );
    },
    [
      calendarProps,
      calendarHeight,
      calendarStyle,
      effectiveCalendarWidth,
      getMarkedDatesForItem,
      horizontal,
      isDateInRange,
      onHeaderLayout,
      scrollToMonth,
      testID
    ]
  );

  const renderStaticHeader = () => {
    if (shouldUseStaticHeader) {
      const onHeaderLayoutToPass = shouldMeasureHeader.current ? onHeaderLayout : undefined;
      shouldMeasureHeader.current = false;
      return (
        <CalendarHeader
          {...headerProps}
          testID={`${testID}.staticHeader`}
          style={staticHeaderStyle}
          month={currentMonth}
          addMonth={addMonth}
          onHeaderLayout={onHeaderLayoutToPass}
          accessibilityElementsHidden={accessibilityElementsHidden} // iOS
          importantForAccessibility={importantForAccessibility} // Android
        />
      );
    }
  };

  /** Viewable month */

  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 20
  });

  const onViewableItemsChanged = useCallback(
    ({viewableItems}: any) => {
      if (scrollTargetIndex.current !== null) {
        return;
      }

      const newVisibleMonth = parseDate(viewableItems[0]?.item);
      const rawIndex = getMonthIndex(newVisibleMonth);
      if (rawIndex === -1) {
        return;
      }

      const index = shouldFixRTL ? pastScrollRange * 2 - rawIndex : rawIndex;
      if (horizontal && lastPageIndex.current !== null && index !== lastPageIndex.current) {
        return;
      }

      if (index !== -1) {
        updateVisibleMonth(items[index], Boolean(horizontal));
      }
    },
    [getMonthIndex, horizontal, items, pastScrollRange, shouldFixRTL, updateVisibleMonth]
  );

  const onViewableItemsChangedRef = useRef(onViewableItemsChanged);

  useEffect(() => {
    onViewableItemsChangedRef.current = onViewableItemsChanged;
  }, [onViewableItemsChanged]);

  const viewabilityConfigCallbackPairs = useRef([
    {
      viewabilityConfig: viewabilityConfig.current,
      onViewableItemsChanged: (info: any) => onViewableItemsChangedRef.current(info)
    }
  ]);

  const listExtraData = useMemo(() => {
    return {
      currentMonth,
      calendarSize
    };
  }, [calendarSize, currentMonth]);

  return (
    <View style={style.current.flatListContainer} testID={testID}>
      <FlatList
        ref={list}
        windowSize={shouldFixRTL ? pastScrollRange + futureScrollRange + 1 : undefined}
        style={listStyle}
        showsVerticalScrollIndicator={showScrollIndicator}
        showsHorizontalScrollIndicator={showScrollIndicator}
        data={items}
        extraData={listExtraData}
        renderItem={renderItem}
        getItemLayout={getItemLayout}
        initialNumToRender={range.current}
        initialScrollIndex={initialDateIndex}
        viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs.current}
        testID={`${testID}.list`}
        onLayout={handleListLayout}
        removeClippedSubviews={removeClippedSubviews}
        pagingEnabled={pagingEnabled}
        scrollEnabled={scrollEnabled}
        scrollsToTop={scrollsToTop}
        horizontal={horizontal}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        keyExtractor={keyExtractor}
        onEndReachedThreshold={onEndReachedThreshold}
        onEndReached={onEndReached}
        nestedScrollEnabled={nestedScrollEnabled}
        onScroll={handleScroll}
        scrollEventThrottle={scrollEventThrottle}
        onMomentumScrollBegin={onMomentumScrollBegin}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        contentContainerStyle={contentContainerStyle}
      />
      {renderStaticHeader()}
    </View>
  );
};

export default forwardRef(CalendarList);
CalendarList.displayName = 'CalendarList';
CalendarList.propTypes = {
  ...Calendar.propTypes,
  pastScrollRange: PropTypes.number,
  futureScrollRange: PropTypes.number,
  calendarWidth: PropTypes.number,
  calendarHeight: PropTypes.number,
  calendarStyle: PropTypes.oneOfType([PropTypes.object, PropTypes.number, PropTypes.array]),
  staticHeader: PropTypes.bool,
  showScrollIndicator: PropTypes.bool,
  animateScroll: PropTypes.bool,
  scrollEnabled: PropTypes.bool,
  scrollsToTop: PropTypes.bool,
  pagingEnabled: PropTypes.bool,
  horizontal: PropTypes.bool,
  keyboardShouldPersistTaps: PropTypes.oneOf(['never', 'always', 'handled']),
  keyExtractor: PropTypes.func,
  onEndReachedThreshold: PropTypes.number,
  onEndReached: PropTypes.func,
  nestedScrollEnabled: PropTypes.bool
};
