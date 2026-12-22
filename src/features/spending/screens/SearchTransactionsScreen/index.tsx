import React, {useCallback} from 'react';
import {FlatList, ScrollView, StyleSheet, TextInput, TouchableOpacity, View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {Amount} from '../../../../ui/atoms/Amount';
import {AppHeader} from '../../../../ui/atoms/AppHeader';
import {Icon} from '../../../../ui/atoms/Icons';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {displayCategoryName} from '../../../../i18n/displayNames';
import {hexToRgba} from '../../../../ui/colorUtils';
import {gs, hitSlop} from '../../../../ui/globalStyles';
import type {SearchScope} from '../../../../domain/filterTransactions';
import type {ExpenseWithCategory} from '../../../../domain/types';
import {useSearchTransactions} from '../../hooks/useSearchTransactions';

const SCOPES: readonly {key: SearchScope; labelKey: 'search.scopeMonth' | 'search.scopeYear' | 'search.scopeAll'}[] = [
  {key: 'month', labelKey: 'search.scopeMonth'},
  {key: 'year', labelKey: 'search.scopeYear'},
  {key: 'all', labelKey: 'search.scopeAll'},
];

export const SearchTransactionsScreen = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const formatAmount = useFormatAmount();
  const search = useSearchTransactions();

  const renderItem = useCallback(
    ({item}: {item: ExpenseWithCategory}) => {
      const catColor = item.category?.color || colors.accentGreen;
      const catIcon = item.category?.icon || 'shapes';
      const catName = item.category ? displayCategoryName(item.category.name, t) : '';
      return (
        <TouchableOpacity
          onPress={() => navigate('UpdateTransactionScreen', {expenseId: item.id})}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${formatAmount(item.amount)}`}
          style={[
            gs.rowBetweenCenter,
            gs.px12,
            gs.py10,
            gs.rounded12,
            gs.mb8,
            {backgroundColor: colors.secondaryAccent},
          ]}>
          <View style={[gs.rowCenter, gs.gap10, gs.flex1]}>
            <View style={[gs.size36, gs.roundedFull, gs.center, {backgroundColor: hexToRgba(catColor, 0.14)}]}>
              <Icon dynamicName={catIcon} size={18} color={catColor} />
            </View>
            <View style={gs.flex1}>
              <PrimaryText size={14} weight="medium" numberOfLines={1}>
                {item.title}
              </PrimaryText>
              <PrimaryText size={11} color={colors.secondaryText} numberOfLines={1}>
                {catName
                  ? `${catName} · ${formatDisplayDate(item.date, 'date')}`
                  : formatDisplayDate(item.date, 'date')}
              </PrimaryText>
            </View>
          </View>
          <Amount size={14} weight="semibold">
            {formatAmount(item.amount)}
          </Amount>
        </TouchableOpacity>
      );
    },
    [colors, formatAmount, t],
  );

  return (
    <PrimaryView colors={colors}>
      <View style={[gs.mt20, gs.mb12]}>
        <AppHeader onPress={goBack} colors={colors} text={t('search.title')} />
      </View>

      <View
        style={[
          gs.rowCenter,
          gs.gap8,
          gs.px12,
          gs.rounded12,
          styles.searchBox,
          {backgroundColor: colors.secondaryAccent, borderColor: colors.inputBorder},
        ]}>
        <Icon name="search" size={18} color={colors.secondaryText} />
        <TextInput
          value={search.query}
          onChangeText={search.setQuery}
          placeholder={t('search.placeholder')}
          placeholderTextColor={colors.secondaryText}
          autoFocus
          returnKeyType="search"
          accessibilityLabel={t('search.title')}
          style={[gs.flex1, styles.searchInput, {color: colors.primaryText}]}
        />
        {search.query.length > 0 ? (
          <TouchableOpacity
            onPress={search.clearQuery}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel={t('search.clearQuery')}>
            <Icon name="x" size={16} color={colors.secondaryText} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[gs.rowCenter, gs.gap8, gs.mt10]}>
        {SCOPES.map(s => {
          const active = search.scope === s.key;
          return (
            <TouchableOpacity
              key={s.key}
              onPress={() => search.setScope(s.key)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{selected: active}}
              accessibilityLabel={t(s.labelKey)}
              style={[
                gs.px12,
                gs.py8,
                gs.rounded10,
                {backgroundColor: active ? colors.accentGreen : colors.secondaryAccent},
              ]}>
              <PrimaryText size={12} weight="medium" color={active ? colors.buttonText : colors.primaryText}>
                {t(s.labelKey)}
              </PrimaryText>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catScroll}
        contentContainerStyle={[gs.rowCenter, gs.gap8, gs.py8]}>
        <TouchableOpacity
          onPress={() => search.setCategoryId(null)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{selected: search.categoryId === null}}
          accessibilityLabel={t('search.allCategories')}
          style={[
            gs.px10,
            gs.py5,
            gs.rounded16,
            {backgroundColor: search.categoryId === null ? colors.accentGreen : colors.secondaryAccent},
          ]}>
          <PrimaryText
            size={12}
            weight="medium"
            color={search.categoryId === null ? colors.buttonText : colors.primaryText}>
            {t('search.allCategories')}
          </PrimaryText>
        </TouchableOpacity>
        {search.categories.map(cat => {
          const selected = search.categoryId === cat.id;
          const label = displayCategoryName(cat.name, t);
          return (
            <TouchableOpacity
              key={cat.id}
              onPress={() => search.setCategoryId(selected ? null : cat.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{selected}}
              accessibilityLabel={label}
              style={[
                gs.px10,
                gs.py5,
                gs.rounded16,
                {backgroundColor: selected ? colors.accentGreen : colors.secondaryAccent},
              ]}>
              <PrimaryText size={12} weight="medium" color={selected ? colors.buttonText : colors.primaryText}>
                {label}
              </PrimaryText>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={[gs.mb10, gs.mt4]}>
        <PrimaryText size={12} color={colors.secondaryText} variant="number">
          {t('search.summary', {count: search.results.length, total: formatAmount(search.totalAmount)})}
        </PrimaryText>
      </View>

      <FlatList
        data={search.results}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={gs.pb80}
        ListEmptyComponent={
          <View style={[gs.center, gs.mt30p]}>
            <View style={[gs.size50, gs.roundedFull, gs.center, {backgroundColor: colors.secondaryAccent}]}>
              <Icon name="search" size={22} color={colors.secondaryText} />
            </View>
            <PrimaryText size={13} color={colors.secondaryText} style={gs.mt10}>
              {t('search.noResults')}
            </PrimaryText>
          </View>
        }
      />
    </PrimaryView>
  );
};

const styles = StyleSheet.create({
  searchBox: {borderWidth: 1, minHeight: 46},
  searchInput: {fontSize: 14, paddingVertical: 10},
  catScroll: {flexGrow: 0, marginTop: 4},
});
