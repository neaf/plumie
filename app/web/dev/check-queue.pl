#!/usr/bin/perl
# The machine-wide queue for heavy check runs: one at a time across every worktree and clone on the machine, in
# arrival order, a newer run of the same branch replacing the older one (docs/Page checks.md "One heavy run at a
# time"). check-queue.sh calls it; nothing else should.
#   check-queue.pl take <owner pid> <where> <repo> <branch> <sha> <what>
#        queues for the slot and holds it while <owner> lives (it ignores INT, TERM and HUP: it ends with its owner,
#        after the owner's teardown). Stdout: "held <seconds waited>" once held. Stderr: one line when it starts
#        waiting, one when it gets the slot after a wait
#   check-queue.pl status            who holds the slot and who waits, one line each
#   check-queue.pl busy              exit 0 while a heavy run holds the slot
#   check-queue.pl cancelled <pid>   prints and removes the line that cancelled <pid>'s run; exit 1 if none did
# The slot is an flock on <dir>/lock, held by the take process: the kernel frees it when that process dies, however
# it dies, so a dead holder never blocks the queue. The queue is one file per waiting run in <dir>/waiting, named by
# its arrival time; a file whose take process is gone is removed by the next reader.
use strict; use warnings;
use Fcntl qw(:flock);
use Time::HiRes qw(time sleep);
use POSIX qw(strftime);
use File::Path qw(make_path);

my $dir = $ENV{PLUMIE_CHECK_QUEUE} // do {
  # the user's temp folder by its fixed name, not $TMPDIR, which a sandbox or a tool can point elsewhere; off macOS
  # (Linux CI, one run per machine) getconf has no such name, and $TMPDIR or /tmp serves
  my $t = `getconf DARWIN_USER_TEMP_DIR 2>/dev/null`; chomp $t;
  $t = $ENV{TMPDIR} || '/tmp' unless $t; $t =~ s{/+$}{}; "$t/plumie-check-queue" };
my $poll = 0.25;
make_path("$dir/waiting");
my @F = qw(key helper owner where repo branch sha since what);

sub alive { my $p = shift; $p && $p =~ /^\d+$/ && (kill(0, $p) || $!{EPERM}) }
sub readRec {
  open(my $fh, '<', shift) or return undef; my $l = <$fh>; close $fh;
  return undef unless defined $l; chomp $l; my %r; @r{@F} = split /\t/, $l, scalar @F;
  defined $r{what} ? \%r : undef }
sub writeRec { my ($file, $r) = @_; my $tmp = "$file.$$";
  open(my $fh, '>', $tmp) or die "check-queue: $tmp: $!\n"; print $fh join("\t", @$r{@F}), "\n"; close $fh;
  rename $tmp, $file }
# the live waiting runs in arrival order; the files of gone ones are removed
sub waiters {
  my @w;
  opendir(my $d, "$dir/waiting") or return ();
  for my $f (sort grep { !/^\./ && !/\.\d+$/ } readdir $d) {
    my $r = readRec("$dir/waiting/$f");
    if ($r && alive($r->{helper})) { $r->{file} = "$dir/waiting/$f"; push @w, $r } else { unlink "$dir/waiting/$f" }
  }
  @w }
sub lockFh { open(my $fh, '>>', "$dir/lock") or die "check-queue: $dir/lock: $!\n"; $fh }
# the holder's record, or undef when the slot is free; a record whose holder is gone is never shown
sub holder {
  my $fh = shift // lockFh();
  if (flock($fh, LOCK_EX | LOCK_NB)) { flock($fh, LOCK_UN); return undef }
  my $r = readRec("$dir/holder");
  return $r if $r && alive($r->{helper});
  { what => '(starting)', where => '?', branch => '?', sha => '?', owner => '?', since => time } }
sub short { substr(shift // '', 0, 7) }
sub hhmm { strftime('%H:%M', localtime shift) }
sub line { my $r = shift; "$r->{where} ($r->{branch} at " . short($r->{sha}) . "), $r->{what}, since " . hhmm($r->{since}) . " (pid $r->{owner})" }
sub secs { my $s = int(shift() + 0.5); $s < 60 ? "$s s" : int($s / 60) . " min " . ($s % 60) . " s" }

my $cmd = shift // '';
if ($cmd eq 'status') {
  my $h = holder(); my @w = waiters();
  print "holds: ", line($h), "\n" if $h;
  print "waits: ", line($_), "\n" for @w;
  print "queue: free\n" unless $h || @w;
  exit 0;
}
if ($cmd eq 'busy') { exit(holder() ? 0 : 1) }
if ($cmd eq 'cancelled') {
  my $f = "$dir/cancel." . (shift // ''); open(my $fh, '<', $f) or exit 1; print <$fh>; close $fh; unlink $f; exit 0;
}
die "usage: check-queue.pl take|status|busy|cancelled …\n" unless $cmd eq 'take' && @ARGV == 6;

my %me; @me{qw(owner where repo branch sha what)} = @ARGV;
@me{qw(helper since key)} = ($$, time, sprintf('%017.6f', time));
$SIG{$_} = 'IGNORE' for qw(INT TERM HUP);
unlink "$dir/cancel.$me{owner}"; # one left by a gone run with this pid
my $lk = lockFh();
# superseding: a run of the same branch (in the same repository) replaces its waiting run, taking its place in the
# queue, and cancels the holder when this run's commit is newer (the holder's is an ancestor of it); each cancelled
# owner gets a TERM, and its trap prints the line written for it and exits with check-queue.sh's QUEUE_CANCELLED
sub same { my $r = shift; $me{branch} ne 'HEAD' && $r->{branch} eq $me{branch} && $r->{repo} eq $me{repo} }
sub cancel { my $r = shift; my $f = "$dir/cancel.$r->{owner}";
  open(my $fh, '>', $f) or return; print $fh "cancelled: superseded by a run of $me{branch} at ", short($me{sha}), "\n"; close $fh;
  kill 'TERM', $r->{owner} }
my $said;
for my $w (waiters()) {
  next unless same($w);
  $me{key} = $w->{key} if $w->{key} lt $me{key};
  unlink $w->{file}; cancel($w);
}
my $h = holder($lk);
if ($h && $h->{key} && same($h) && $h->{sha} ne $me{sha}
    && system('git', '-C', $me{repo}, 'merge-base', '--is-ancestor', $h->{sha}, $me{sha}) == 0) {
  # the holder's place: ahead of everyone who came after it
  $me{key} = $h->{key}; cancel($h);
  print STDERR "superseding the check run in ", line($h), "\n"; $said = 1;
}
my $ticket = "$dir/waiting/$me{key}-$$";
writeRec($ticket, \%me);
END { unlink $ticket if $ticket && -e $ticket && $$ == $me{helper} }

my $t0 = time;
while (1) {
  exit 0 unless alive($me{owner});
  my @w = waiters();
  last if @w && $w[0]{helper} == $$ && flock($lk, LOCK_EX | LOCK_NB);
  unless ($said) {
    my ($ahead) = grep { $w[$_]{helper} == $$ } 0 .. $#w; $ahead //= 0;
    my $h = holder($lk);
    my $who = $h ? "the check run in $h->{where}, started " . hhmm($h->{since}) . " (pid $h->{owner})"
                 : "the check run in $w[0]{where}, queued " . hhmm($w[0]{since}) . " (pid $w[0]{owner})";
    my $more = $ahead - ($h ? 0 : 1);
    print STDERR "waiting for $who", ($more > 0 ? ", $more more ahead" : ''), "\n"; $said = 1;
  }
  sleep $poll;
}
my $waited = time - $t0;
$me{since} = time;
writeRec("$dir/holder", \%me);
unlink $ticket;
print STDERR "got the check slot after ", secs($waited), "\n" if $said;
$| = 1; print "held ", int($waited + 0.5), "\n";
# from here on nothing of the owner's output stays open in this process
open STDOUT, '>', '/dev/null'; open STDERR, '>', '/dev/null';
sleep $poll while alive($me{owner});
my $r = readRec("$dir/holder");
unlink "$dir/holder" if $r && $r->{helper} == $$;
exit 0;
